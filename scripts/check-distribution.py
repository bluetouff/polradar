"""Reject deployment details before uploading a public build or operator package."""
import argparse
import base64
import binascii
import gzip
import io
from pathlib import Path
import re
import subprocess
import tarfile
from urllib.parse import unquote_to_bytes
import zlib

ROOT = Path(__file__).resolve().parents[1]
# Fast literal checks keep the full-site pass linear even on large, minified
# documents. The detailed expressions below distinguish paths from public URLs.
PATH_PREFIX = re.compile(rb'/(?:var|etc|srv|opt|home|users|usr/local|root|private|run)/')
HOST_SUFFIX = re.compile(rb'\.(?:internal|localdomain|lan)\b')
PRIVATE_MARKERS = (
    b'file:///', b':\\', b'.gserviceaccount.com', b'private key-----',
    b'github_pat_', b'ghp_', b'gho_', b'ghu_', b'ghs_', b'ghr_',
)
HOST_MARKERS = tuple(word.encode() for word in (
    'déploiement sur ', 'installé sur ', 'opérateur sur ', 'services de polradar sur ',
    'usage sur ', 'préparé sur ', 'activer un service sur ', 'ssh', 'scp',
))
PRIVATE = re.compile(
    rb'(?<![a-z0-9._/-])/(?:var|etc|srv|opt|home|users|usr/local|root|private|run/user)/'
    rb'|/run/[a-z0-9._/-]+[.]sock\b|[a-z]:\\(?:users|inetpub)\\|file:///'
    rb'|(?<=[a-z0-9.-])@[a-z0-9-]+[.]iam[.]gserviceaccount[.]com'
    rb'|(?<=[a-z0-9-])[.](?:internal|localdomain|lan)\b'
    rb'|-----BEGIN (?:OPENSSH |RSA |EC |ENCRYPTED |DSA )?PRIVATE KEY-----\s+[a-z0-9+/]{20}'
    rb'|\b(?:github_pat_[a-z0-9_]{40,}|gh[pousr]_[a-z0-9]{32,})\b',
    re.I,
)
HOST = re.compile(
    r'(?:[Dd]éploiement|[Ii]nstallé|[Oo]pérateur|[Ss]ervices de Polradar|'
    r'[Uu]sage|[Pp]réparé|[Aa]ctiver un service) sur (?!Debian\b|Linux\b|GitHub\b)[A-Z][\w.-]+'
    r'|(?:ssh|scp)\s+(?:-\S+\s+)*[\w.-]+@[\w.-]+'
)
BLOCKED = {'layout.json', 'reader.json', '.env', '.htpasswd', '.git'}
SITE_TEXT = {'.html', '.css', '.js', '.json', '.xml', '.txt', '.svg'}
# Keep the expanded limits aligned with the two public index readers.
INDEX_LIMITS = {
    'api/recherche-compacte.bin': 64 << 20,  # search-inverted.mjs
    'api/index-preuves.txt': 32 << 20,  # retrieval_compiled.go
}
MAX_CORPUS = 64 << 20  # reconstructed corpus limit in pull-release.py


def check_name(name):
    name = name.lower()
    parts = Path(name).parts
    if (BLOCKED.intersection(parts) or any(part.startswith('.env.') for part in parts)
            or name.endswith(('.pem', '.key', '.log', '.bak', '.p12', '.pfx', '.htpasswd'))):
        raise ValueError('Private file in publication')


def check(name, data, *, binary=False):
    check_name(name)
    if binary:
        # The Go standard library also embeds generic OS lookup paths.
        if re.search(rb'/(?:var|run|etc|srv|usr/local)/[\w./-]{0,100}polradar', data, re.I):
            raise ValueError('Installation path in executable')
        return
    text = unquote_to_bytes(data) if b'%' in data else data
    if b'\\' in text:
        text = text.replace(b'\\/', b'/').replace(b'\\u002F', b'/').replace(b'\\u002f', b'/')
    lower = text.lower()
    possible_private = (PATH_PREFIX.search(lower) or HOST_SUFFIX.search(lower)
                        or any(marker in lower for marker in PRIVATE_MARKERS))
    possible_host = any(marker in lower for marker in HOST_MARKERS)
    if ((possible_private and PRIVATE.search(text))
            or (possible_host and HOST.search(text.decode('utf-8', 'replace')))):
        # Do not echo the offending bytes or a possibly sensitive filename.
        raise ValueError('Review deployment details in publication')


def check_docs():
    names = subprocess.check_output(['git', 'ls-files', '-z', '--', '*.md', 'deploy', 'mcp/deploy'], cwd=ROOT)
    for name in names.decode().split('\0'):
        if not name:
            continue
        path = ROOT / name
        if path.is_symlink() or not path.is_file() or path.resolve() != path:
            raise ValueError('Unexpected documentation entry')
        check(name, path.read_bytes())


def check_search_index(name, stream):
    limit = INDEX_LIMITS[name]
    try:
        if name == 'api/index-preuves.txt':
            stream = io.BytesIO(base64.b64decode(stream.read(), validate=True))
        with gzip.GzipFile(fileobj=stream) as packed:
            text = packed.read(limit + 1)
    except (binascii.Error, gzip.BadGzipFile, EOFError, zlib.error):
        raise ValueError('Invalid compressed search index') from None
    if not text:
        raise ValueError('Empty search index')
    if len(text) > limit:
        raise ValueError('Oversized search index')
    check(name, text)


def check_archive(path, site=False, *, corpus_parts=None):
    with tarfile.open(path, 'r|gz') as archive:
        for member in archive:
            if member.isdir():
                continue
            if not member.isfile() or not 0 <= member.size <= (128 << 20):
                raise ValueError('Unexpected distribution entry')
            name = member.name
            check_name(name)
            if site and name in INDEX_LIMITS:
                if member.size > (10 << 20):
                    raise ValueError('Oversized compressed search index')
                check_search_index(name, archive.extractfile(member))
                continue
            if site and Path(name).suffix.lower() not in SITE_TEXT:
                continue
            if site and corpus_parts is not None and name.startswith('api/corpus-parts/'):
                if (name in corpus_parts or len(corpus_parts) >= 128
                        or sum(map(len, corpus_parts.values())) + member.size > MAX_CORPUS):
                    raise ValueError('Invalid corpus partitions')
                corpus_parts[name] = archive.extractfile(member).read()
                continue
            check(name, archive.extractfile(member).read(), binary=name == 'polradar-mcp')


def check_site_archives(archives):
    # Byte partitions may split a sensitive value across two separate archives.
    parts = {}
    for archive in archives:
        check_archive(archive, site=True, corpus_parts=parts)
    if parts:
        check('api/corpus.json', b''.join(parts[name] for name in sorted(parts)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=('site', 'services'))
    kind = parser.parse_args().kind
    output = ROOT / 'artifacts'
    if kind == 'site':
        check_docs()
        check_archive(output / 'polradar-goaccess.tar.gz')
        archives = list(output.glob('site-segment-*.tar.gz')) or [output / 'site.tar.gz']
        check_site_archives(archives)
    else:
        script = output / 'polradar-activer.sh'
        check(script.name, script.read_bytes())
        for component in ('gsc', 'mcp-linux-amd64', 'mcp-linux-arm64'):
            check_archive(output / ('polradar-' + component + '.tar.gz'))


if __name__ == '__main__':
    main()
