"""Reject deployment details before uploading a public build or operator package."""
import argparse
from pathlib import Path
import re
import subprocess
import tarfile
from urllib.parse import unquote_to_bytes

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = re.compile(
    rb'(?<![a-z0-9._/-])/(?:var|etc|srv|opt|home|users|usr/local|root|private|run/user)/'
    rb'|/run/[a-z0-9._/-]+[.]sock\b|[a-z]:\\(?:users|inetpub)\\|file:///'
    rb'|[a-z0-9.-]+@[a-z0-9-]+[.]iam[.]gserviceaccount[.]com'
    rb'|\b[a-z0-9-]+[.](?:internal|localdomain|lan)\b'
    rb'|-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----\s+[a-z0-9+/]{20}',
    re.I,
)
HOST = re.compile(
    r'(?:[Dd]éploiement|[Ii]nstallé|[Oo]pérateur|[Ss]ervices de Polradar|'
    r'[Uu]sage|[Pp]réparé|[Aa]ctiver un service) sur (?!Debian\b|Linux\b|GitHub\b)[A-Z][\w.-]+'
    r'|(?:ssh|scp)\s+(?:-\S+\s+)*[\w.-]+@[\w.-]+'
)
BLOCKED = {'layout.json', 'reader.json', '.env', '.htpasswd', '.git'}


def check(name, data, *, binary=False):
    if BLOCKED.intersection(Path(name).parts) or name.endswith(('.pem', '.key', '.log', '.bak')):
        raise ValueError('Private file in publication')
    if binary:
        # The Go standard library also embeds generic OS lookup paths.
        if re.search(rb'/(?:var|run|etc|srv|usr/local)/[\w./-]{0,100}polradar', data, re.I):
            raise ValueError('Installation path in executable')
        return
    text = unquote_to_bytes(data.replace(b'\\/', b'/')) if b'%' in data or b'\\/' in data else data
    if PRIVATE.search(text) or HOST.search(text.decode('utf-8', 'replace')):
        # Do not echo the offending bytes or a possibly sensitive filename.
        raise ValueError('Review deployment details in publication')


def check_docs():
    names = subprocess.check_output(['git', 'ls-files', '-z', '--', '*.md', 'deploy', 'mcp/deploy'], cwd=ROOT)
    for name in names.decode().split('\0'):
        if name:
            check(name, (ROOT / name).read_bytes())


def check_archive(path, site=False):
    with tarfile.open(path, 'r|gz') as archive:
        for member in archive:
            if member.isdir():
                continue
            if not member.isfile() or member.size > (128 << 20):
                raise ValueError('Unexpected distribution entry')
            name = member.name
            check(name, b'')
            if site and name.removeprefix('en/').strip('/') not in {
                'api/index.html', 'api/openapi.json', 'mcp/documentation/index.html',
                'api/exports-v1.json', 'llms.txt', 'llms-full.txt',
            }:
                continue
            check(name, archive.extractfile(member).read(), binary=name == 'polradar-mcp')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=('site', 'services'))
    kind = parser.parse_args().kind
    output = ROOT / 'artifacts'
    if kind == 'site':
        check_docs()
        check_archive(output / 'polradar-goaccess.tar.gz')
        archives = list(output.glob('site-segment-*.tar.gz')) or [output / 'site.tar.gz']
        for archive in archives:
            check_archive(archive, site=True)
    else:
        script = output / 'polradar-activer.sh'
        check(script.name, script.read_bytes())
        for component in ('gsc', 'mcp-linux-amd64', 'mcp-linux-arm64'):
            check_archive(output / ('polradar-' + component + '.tar.gz'))


if __name__ == '__main__':
    main()
