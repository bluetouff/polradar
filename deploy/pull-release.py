#!/usr/bin/env python3
"""Unprivileged, fail-closed pull deployment. Python standard library only."""
import argparse
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
import fcntl
from functools import partial
import gzip
import hashlib
from http.client import HTTPException, HTTPSConnection
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import tarfile
import tempfile
import time
from typing import NamedTuple
import urllib.parse
import urllib.request

MAX_ARCHIVE = 36 * 1024 * 1024
MAX_EXPANDED = 256 * 1024 * 1024
MAX_FILE = 10 * 1024 * 1024
MAX_FILES = 10000
PARTITIONED_MAX_ARCHIVE = 96 * 1024 * 1024
PARTITIONED_MAX_EXPANDED = 768 * 1024 * 1024
PARTITIONED_MAX_FILES = 20000
SEGMENT_MAX_ARCHIVE = 33 * 1024 * 1024
SEGMENT_MAX_EXPANDED = 32 * 1024 * 1024
SEGMENT_MAX_FILES = 4000
SEGMENTED_MAX_ARCHIVE = 320 * 1024 * 1024
SEGMENTED_MAX_EXPANDED = 2048 * 1024 * 1024
SEGMENTED_MAX_FILES = 60000
SEGMENTED_MAX_SEARCH = 24 * 1024 * 1024
MAX_SEGMENTS = 192
MAX_RELEASE_ASSETS = 208
SEGMENTS_MANIFEST = 'site-segments.json'
SEGMENTS_BUNDLE = 'site-segments.sigstore.json'
MAX_SEGMENTS_MANIFEST = 128 * 1024
MAX_SEGMENTS_BUNDLE = 4 * 1024 * 1024
SEGMENT_ASSET_PREFIX = 'site-segment-'
DOSSIERS = 'api/dossiers.json'
LEGACY_MCP_DOSSIERS_LIMIT = 8 * 1024 * 1024
PARTITIONED_DOSSIERS_LIMIT = 16 * 1024 * 1024
RELATIONS = 'api/relations-documentaires.json'
ENGLISH = 'api/presentations-en.json'


class ReaderBudget(NamedTuple):
    segmented: int
    legacy: int
    capability: str


# Only these specific files can use the extended MCP reader budgets. The
# installed service may be older than the packager or the site deployer.
READER_BUDGETS = {
    DOSSIERS: ReaderBudget(20 << 20, LEGACY_MCP_DOSSIERS_LIMIT, 'limiteDossiersOctets'),
    RELATIONS: ReaderBudget(12 << 20, MAX_FILE, 'limiteRelationsOctets'),
    ENGLISH: ReaderBudget(12 << 20, MAX_FILE, 'limitePresentationsEnOctets'),
}
CORPUS = 'api/corpus.json'
SEARCH_INDEX = 'api/recherche.json'
CORPUS_PARTS_MANIFEST = 'api/corpus-parts.json'
CORPUS_PARTS_PREFIX = 'api/corpus-parts/'
MAX_CORPUS = 64 * 1024 * 1024
MAX_CORPUS_PART = 2 * 1024 * 1024
MAX_CORPUS_PARTS = 128
MAX_CORPUS_PARTS_MANIFEST = 32 * 1024
LOCAL_REQUEST_TIMEOUT = 10
# The cold reader may need the full 15-second service and proxy timeout.
CORPUS_ACTIVATION_TIMEOUT = 16
EXTENSIONS = {'.html', '.css', '.js', '.json', '.xml', '.txt', '.svg', '.png', '.jpg', '.jpeg', '.webp', '.avif', '.ico', '.woff2'}
STATIC_PATH_EXCEPTIONS = {'api/recherche-compacte.bin'}
PATH_COMPONENT = re.compile(r'[A-Za-z0-9_][A-Za-z0-9_.-]{0,180}')
REQUIRED_FILES = {'index.html', 'build.json', 'robots.txt', 'sitemap.xml'}
HOSTS = {'api.github.com', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'}
SHA = re.compile(r'[0-9a-f]{40}')
FINGERPRINT = re.compile(r'[0-9a-f]{64}')
DEPLOYED = re.compile(rb'^Deployed ([0-9a-f]{40}); local HTTPS checks passed\.$', re.MULTILINE)
COLLECTION = re.compile(r'[a-z][A-Za-z0-9]{0,59}')
PUBLIC_SURFACES = {
    'index.html', 'statistiques/index.html', 'recherche/index.html',
    'comparer/index.html', 'sondages/index.html', 'api/corpus.json',
    'api/recherche.json', 'api/exports-v1.json',
    'api/qualite-documentaire.json', 'data/enquetes.json',
    'data/choix-suivi.json', 'rss.xml', 'breves/rss.xml', 'sitemap.xml',
}
DOCUMENTARY_INDICATORS_SURFACE = 'api/indicateurs-documentaires.json'
RADAR_SURFACES = {'radar/index.html', 'api/radar/index.json', 'api/radar/registre.json',
                  'api/radar/archives.json', 'api/radar/v1.json'}
ENGLISH_SURFACES = {
    'api/presentations-en.json', 'en/search/index.html', 'en/compare/retirement-age/index.html',
    'en/compare/retirement-age-csv.txt', 'en/evolution/index.html', 'en/evolution-csv.txt',
    'en/method/index.html',
}


def surface_hashes(manifest):
    if 'sha256' not in manifest:
        return {}  # Previous releases remain available for rollback.
    values = manifest['sha256']
    if (not isinstance(values, dict)
            or set(values) not in (PUBLIC_SURFACES, PUBLIC_SURFACES | {DOCUMENTARY_INDICATORS_SURFACE})
            or any(not isinstance(v, str) or not FINGERPRINT.fullmatch(v)
                   for v in values.values())):
        raise ValueError('Invalid public surface manifest')
    radar = manifest.get('radar', {})
    if 'radar' in manifest and (not isinstance(radar, dict) or set(radar) != RADAR_SURFACES or
            any(not isinstance(value, str) or not FINGERPRINT.fullmatch(value) for value in radar.values())):
        raise ValueError('Manifeste public du Radar invalide')
    english = manifest.get('english', {})
    if 'english' in manifest and (not isinstance(english, dict) or set(english) != ENGLISH_SURFACES or
            any(not isinstance(value, str) or not FINGERPRINT.fullmatch(value) for value in english.values())):
        raise ValueError('Manifeste public anglais invalide')
    documentary = manifest.get('documentary', {})
    if 'documentary' in manifest and (not isinstance(documentary, dict)
            or set(documentary) != {DOCUMENTARY_INDICATORS_SURFACE}
            or DOCUMENTARY_INDICATORS_SURFACE in values
            or any(not isinstance(value, str) or not FINGERPRINT.fullmatch(value)
                   for value in documentary.values())):
        raise ValueError('Manifeste des indicateurs documentaires invalide')
    return {**values, **radar, **english, **documentary}


def public_url(url):
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme != 'https' or parsed.hostname not in HOSTS or parsed.username or parsed.password or parsed.port not in (None, 443):
        raise ValueError('Untrusted download destination')
    return url


class SafeRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, new_url):
        public_url(new_url)
        return super().redirect_request(request, fp, code, message, headers, new_url)


def download(url, limit):
    request = urllib.request.Request(public_url(url), headers={'User-Agent': 'Polradar-Public-Deployer/1', 'Accept': 'application/vnd.github+json' if urllib.parse.urlsplit(url).hostname == 'api.github.com' else 'application/octet-stream'})
    with urllib.request.build_opener(SafeRedirect()).open(request, timeout=30) as response:
        public_url(response.url)
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError('Download too large')
    return data


def api(repository, suffix):
    return json.loads(download(f'https://api.github.com/repos/{repository}/{suffix}', 2 * 1024 * 1024))


class ArchiveBudget(NamedTuple):
    compressed: int
    expanded: int
    members: int
    partitioned: bool = False


def archive_budget(partitioned=False):
    if partitioned:
        return ArchiveBudget(PARTITIONED_MAX_ARCHIVE, PARTITIONED_MAX_EXPANDED, PARTITIONED_MAX_FILES, partitioned=True)
    return ArchiveBudget(MAX_ARCHIVE, MAX_EXPANDED, MAX_FILES)


def archive_prefix(compressed, expected_sha):
    header = compressed.read(tarfile.BLOCKSIZE)
    try:
        first = tarfile.TarInfo.frombuf(header, 'utf-8', 'strict')
    except (tarfile.HeaderError, UnicodeError):
        # Let the full TAR reader handle older or invalid headers within legacy limits.
        return header, False
    if first.name != CORPUS_PARTS_MANIFEST:
        return header, False
    if first.type not in (tarfile.REGTYPE, tarfile.AREGTYPE) or first.mode & 0o111 or not 0 < first.size <= MAX_CORPUS_PARTS_MANIFEST:
        raise ValueError('Invalid leading corpus manifest')
    raw = compressed.read(first.size)
    if len(raw) != first.size:
        raise ValueError('Incomplete leading corpus manifest')
    manifest = parse_corpus_manifest(raw)
    if expected_sha is not None and manifest['sourceCommit'] != expected_sha:
        raise ValueError('Corpus transport provenance mismatch')
    return header + raw, True


@contextmanager
def bounded_tar(archive, *, expected_sha=None, staging=None, budget=None, expanded_bytes=None):
    """Check the complete gzip stream, including bytes after the TAR end markers."""
    if expanded_bytes is not None and (budget is None or type(expanded_bytes) is not int
                                       or not 0 < expanded_bytes <= min(budget.expanded, SEGMENT_MAX_EXPANDED)):
        raise ValueError('Invalid segment expanded size')
    if len(archive) > (budget.compressed if budget else PARTITIONED_MAX_ARCHIVE):
        raise ValueError('Compressed archive too large')
    with gzip.GzipFile(fileobj=io.BytesIO(archive)) as compressed:
        prefix = b''
        if budget is None:
            prefix, partitioned = archive_prefix(compressed, expected_sha)
            budget = archive_budget(partitioned)
        if len(archive) > budget.compressed:
            raise ValueError('Compressed archive too large')
        ceiling, error = budget.expanded, 'Expanded archive too large'
        if expanded_bytes is not None:
            ceiling, error = expanded_bytes, 'Invalid segment expanded size'
        if staging is not None:
            # Retain the same disk reserve even for memory-backed segments.
            space = shutil.disk_usage(staging).free // 2
            if space < ceiling:
                ceiling, error = space, 'Insufficient staging disk space'
        remaining = ceiling - len(prefix)
        if remaining < 0:
            raise ValueError(error)
        # Only a single size-checked segment fits here. Large legacy TARs stay on disk.
        with (io.BytesIO() if expanded_bytes is not None else tempfile.TemporaryFile(dir=staging)) as expanded:
            expanded.write(prefix)
            while True:
                chunk = compressed.read(min(64 * 1024, remaining + 1))
                if not chunk:
                    break
                if len(chunk) > remaining:
                    raise ValueError(error)
                expanded.write(chunk)
                remaining -= len(chunk)
            if expanded_bytes is not None and expanded.tell() != expanded_bytes:
                raise ValueError('Invalid segment expanded size')
            expanded.seek(0)
            with tarfile.open(fileobj=expanded, mode='r:') as bundle:
                yield bundle, budget


def part_name(index):
    return f'{CORPUS_PARTS_PREFIX}{index:03d}.txt'


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate manifest key')
        result[key] = value
    return result


def parse_corpus_manifest(raw):
    manifest = json.loads(raw, object_pairs_hook=unique_object)
    if (not isinstance(manifest, dict)
            or set(manifest) != {'version', 'sourceCommit', 'sha256', 'bytes', 'partitions'}
            or type(manifest['version']) is not int or manifest['version'] != 1
            or not isinstance(manifest['sourceCommit'], str) or not SHA.fullmatch(manifest['sourceCommit'])
            or not isinstance(manifest['sha256'], str) or not FINGERPRINT.fullmatch(manifest['sha256'])
            or type(manifest['bytes']) is not int or not 0 < manifest['bytes'] <= MAX_CORPUS):
        raise ValueError('Corpus transport provenance mismatch')
    parts = manifest['partitions']
    if not isinstance(parts, list) or not 1 <= len(parts) <= MAX_CORPUS_PARTS:
        raise ValueError('Unexpected corpus partition inventory')
    offset = 0
    for part in parts:
        if (not isinstance(part, dict) or set(part) != {'collection', 'offset', 'bytes', 'sha256'}
                or not isinstance(part['collection'], str) or not COLLECTION.fullmatch(part['collection'])
                or type(part['offset']) is not int or part['offset'] != offset
                or type(part['bytes']) is not int or not 0 < part['bytes'] <= MAX_CORPUS_PART
                or not isinstance(part['sha256'], str) or not FINGERPRINT.fullmatch(part['sha256'])):
            raise ValueError('Invalid corpus partition')
        offset += part['bytes']
    if offset != manifest['bytes']:
        raise ValueError('Invalid corpus partition total')
    return manifest


def corpus_parts(sizes, open_member, expected_sha, digest):
    fragments = {name for name in sizes if name.startswith(CORPUS_PARTS_PREFIX)}
    if CORPUS_PARTS_MANIFEST not in sizes:
        if fragments or CORPUS not in sizes:
            raise ValueError('Incomplete corpus transport')
        return None
    if CORPUS in sizes or not 0 < sizes[CORPUS_PARTS_MANIFEST] <= MAX_CORPUS_PARTS_MANIFEST:
        raise ValueError('Invalid corpus transport')
    with open_member(CORPUS_PARTS_MANIFEST) as raw:
        manifest = parse_corpus_manifest(raw.read())
    if manifest['sourceCommit'] != expected_sha or manifest['sha256'] != digest:
        raise ValueError('Corpus transport provenance mismatch')
    parts = manifest['partitions']
    if fragments != {part_name(i) for i in range(len(parts))}:
        raise ValueError('Unexpected corpus partition inventory')
    if any(sizes[part_name(i)] != part['bytes'] for i, part in enumerate(parts)):
        raise ValueError('Invalid corpus partition size')
    return manifest


def assemble_corpus(open_member, target, manifest):
    digest = hashlib.sha256()
    with target.open('xb') as output:
        for i, part in enumerate(manifest['partitions']):
            with open_member(part_name(i)) as source:
                data = source.read()
            if len(data) != part['bytes'] or hashlib.sha256(data).hexdigest() != part['sha256']:
                raise ValueError('Corpus partition checksum mismatch')
            digest.update(data)
            output.write(data)
    if digest.hexdigest() != manifest['sha256']:
        raise ValueError('Corpus checksum mismatch')
    target.chmod(0o644)


def digest_stream(stream):
    checksum = hashlib.sha256()
    for chunk in iter(lambda: stream.read(64 * 1024), b''):
        checksum.update(chunk)
    return checksum.hexdigest()


def missing_parents(name, known):
    """Return parents of a validated archive path up to the first known directory."""
    parents = []
    parent = name.rpartition('/')[0]
    while parent and parent not in known:
        parents.append(parent)
        parent = parent.rpartition('/')[0]
    return parents


def installed_space(sizes, destination):
    fs = os.statvfs(destination)
    block = fs.f_frsize or fs.f_bsize
    dirs = set()
    for name in sizes:
        dirs.update(missing_parents(name, dirs))
    blocks = sum((size + block - 1) // block for size in sizes.values()) + len(dirs)
    return blocks * block


def file_limit(name, *, segmented=False, partitioned=False):
    if segmented and name in READER_BUDGETS:
        return READER_BUDGETS[name].segmented
    if name == DOSSIERS and partitioned:
        return PARTITIONED_DOSSIERS_LIMIT
    return SEGMENTED_MAX_SEARCH if segmented and name == SEARCH_INDEX else MAX_FILE


def static_members(bundle, budget, previous=(), *, segmented=False):
    members = {}
    total = 0
    for member in bundle:
        name = member.name
        if any(not PATH_COMPONENT.fullmatch(part) for part in name.split('/')):
            raise ValueError('Unsafe archive path')
        if name in previous or name in members or len(members) >= budget.members:
            raise ValueError('Duplicate path or too many files')
        allowed = name in STATIC_PATH_EXCEPTIONS or PurePosixPath(name).suffix.lower() in EXTENSIONS
        if member.type not in (tarfile.REGTYPE, tarfile.AREGTYPE) or member.mode & 0o111 or not allowed:
            raise ValueError('Non-static archive member')
        total += member.size
        if member.size < 0 or member.size > file_limit(name, segmented=segmented, partitioned=budget.partitioned) or total > budget.expanded:
            raise ValueError('Static file too large')
        members[name] = member
    return members


def validate_build(sizes, open_member, expected_sha):
    if not REQUIRED_FILES.issubset(sizes):
        raise ValueError('Incomplete static release')
    if sizes['build.json'] > 8192:
        raise ValueError('Build manifest too large')
    with open_member('build.json') as raw:
        manifest = json.load(raw, object_pairs_hook=unique_object)
    if not isinstance(manifest, dict) or manifest.get('sourceCommit') != expected_sha or manifest.get('repository') != 'bluetouff/polradar':
        raise ValueError('Build provenance mismatch')
    return surface_hashes(manifest)


def extract_members(names, open_member, destination, directories):
    # The staging root remains private. Never reuse a directory we didn't create.
    root = os.fspath(destination)
    for name in names:
        for parent in reversed(missing_parents(name, directories)):
            path = os.path.join(root, parent)
            os.mkdir(path, 0o755)
            os.chmod(path, 0o755)
            directories.add(parent)
        with open_member(name) as source, open(os.path.join(root, name), 'xb') as output:
            shutil.copyfileobj(source, output, length=64 * 1024)
            os.fchmod(output.fileno(), 0o644)


def verify_surfaces(destination, sizes, hashes, parts):
    for name, digest in hashes.items():
        if name == CORPUS and parts is not None:
            continue  # The reconstructed bytes already match this exact digest.
        if name not in sizes:
            raise ValueError(f'Public surface missing: {name}')
        with (destination / name).open('rb') as stream:
            if digest_stream(stream) != digest:
                raise ValueError(f'Public surface checksum mismatch: {name}')


def extract_static(archive, destination, expected_sha):
    """Never use extractall: reject traversal, links, executables and oversized data."""
    if not SHA.fullmatch(expected_sha):
        raise ValueError('Invalid source commit')
    with bounded_tar(archive, expected_sha=expected_sha, staging=destination) as (bundle, budget):
        members = static_members(bundle, budget)
        sizes = {name: member.size for name, member in members.items()}

        def open_member(name):
            return bundle.extractfile(members[name])

        hashes = validate_build(sizes, open_member, expected_sha)
        parts = corpus_parts(sizes, open_member, expected_sha, hashes.get(CORPUS))
        installed = {name: size for name, size in sizes.items() if not name.startswith(CORPUS_PARTS_PREFIX)}
        if parts is not None:
            installed[CORPUS] = parts['bytes']
        if shutil.disk_usage(destination).free < installed_space(installed, destination):
            raise ValueError('Insufficient staging disk space')
        extract_members((name for name in installed if name != CORPUS or parts is None), open_member, destination, set())
        if parts is not None:
            assemble_corpus(open_member, destination / CORPUS, parts)
    verify_surfaces(destination, sizes, hashes, parts)


def segment_budget():
    return ArchiveBudget(SEGMENT_MAX_ARCHIVE, SEGMENT_MAX_EXPANDED, SEGMENT_MAX_FILES)


def segment_family(name):
    return name.split('/', 1)[0] if '/' in name else ''


def segment_name(family, index):
    stem = f'dir-{family}' if family else 'root'
    return f'{SEGMENT_ASSET_PREFIX}{stem}-{index:03d}.tar.gz'


def parse_segments(raw, expected_sha):
    if len(raw) > MAX_SEGMENTS_MANIFEST:
        raise ValueError('Segments manifest too large')
    manifest = json.loads(raw, object_pairs_hook=unique_object)
    if (not SHA.fullmatch(expected_sha) or not isinstance(manifest, dict)
            or set(manifest) != {'version', 'sourceCommit', 'segments'}
            or type(manifest['version']) is not int or manifest['version'] != 1
            or manifest['sourceCommit'] != expected_sha):
        raise ValueError('Segments manifest provenance mismatch')
    segments = manifest['segments']
    if not isinstance(segments, list) or not 1 <= len(segments) <= MAX_SEGMENTS:
        raise ValueError('Invalid segment count')
    budget = segment_budget()
    families = {}
    for entry in segments:
        if (not isinstance(entry, dict)
                or set(entry) != {'file', 'family', 'sha256', 'bytes', 'expandedBytes', 'files'}):
            raise ValueError('Invalid segment entry')
        family = entry['family']
        if not isinstance(family, str) or (family and not PATH_COMPONENT.fullmatch(family)):
            raise ValueError('Invalid segment family')
        index = families.get(family, 0)
        families[family] = index + 1
        if (entry['file'] != segment_name(family, index)
                or not isinstance(entry['sha256'], str) or not FINGERPRINT.fullmatch(entry['sha256'])
                or type(entry['bytes']) is not int or not 0 < entry['bytes'] <= budget.compressed
                or type(entry['expandedBytes']) is not int or not 0 < entry['expandedBytes'] <= budget.expanded
                or entry['expandedBytes'] % tarfile.BLOCKSIZE
                or type(entry['files']) is not int or not 0 < entry['files'] <= budget.members):
            raise ValueError('Invalid segment limits or identity')
    if (sum(entry['bytes'] for entry in segments) > SEGMENTED_MAX_ARCHIVE
            or sum(entry['expandedBytes'] for entry in segments) > SEGMENTED_MAX_EXPANDED
            or sum(entry['files'] for entry in segments) > SEGMENTED_MAX_FILES):
        raise ValueError('Aggregate segmented release too large')
    return segments


def verify_segment(entry, archive):
    if len(archive) != entry['bytes'] or hashlib.sha256(archive).hexdigest() != entry['sha256']:
        raise ValueError('Segment checksum or size mismatch')


def extract_segmented(segments, destination, expected_sha, load_segment):
    """Prepare one private edition with one bounded TAR in memory at a time."""
    sizes = {}
    directories = set()
    budget = segment_budget()
    for entry in segments:
        archive = load_segment(entry)
        verify_segment(entry, archive)
        with bounded_tar(archive, staging=destination, budget=budget, expanded_bytes=entry['expandedBytes']) as (bundle, _):
            members = static_members(bundle, budget, sizes, segmented=True)
            if len(members) != entry['files'] or any(segment_family(name) != entry['family'] for name in members):
                raise ValueError('Segment membership mismatch')
            current = {name: member.size for name, member in members.items()}
            if shutil.disk_usage(destination).free < installed_space(current, destination):
                raise ValueError('Insufficient staging disk space')

            def open_tar_member(name):
                return bundle.extractfile(members[name])

            extract_members(current, open_tar_member, destination, directories)
            sizes.update(current)
        del archive

    def open_member(name):
        return (destination / name).open('rb')

    hashes = validate_build(sizes, open_member, expected_sha)
    parts = corpus_parts(sizes, open_member, expected_sha, hashes.get(CORPUS))
    if parts is not None:
        required = installed_space({CORPUS: parts['bytes']}, destination)
        if shutil.disk_usage(destination).free < required:
            raise ValueError('Insufficient staging disk space for corpus assembly')
        assemble_corpus(open_member, destination / CORPUS, parts)
        for index in range(len(parts['partitions'])):
            (destination / part_name(index)).unlink()
        (destination / CORPUS_PARTS_PREFIX).rmdir()
    verify_surfaces(destination, sizes, hashes, parts)


def read_local_asset(path, limit):
    """Read a bounded regular file without following a link or waiting on a pipe."""
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as source:
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or not 0 < info.st_size <= limit:
            raise ValueError('Invalid local release asset')
        raw = source.read(limit + 1)
        if not 0 < len(raw) <= limit:
            raise ValueError('Invalid local release asset size')
        return raw


def extract_release(path, destination, expected_sha):
    """Read locally packaged outputs used by CI and growth rehearsals."""
    if path.name == SEGMENTS_MANIFEST:
        segments = parse_segments(read_local_asset(path, MAX_SEGMENTS_MANIFEST), expected_sha)

        def load_segment(entry):
            return read_local_asset(path.parent / entry['file'], entry['bytes'])

        extract_segmented(segments, destination, expected_sha, load_segment)
    else:
        extract_static(read_local_asset(path, PARTITIONED_MAX_ARCHIVE), destination, expected_sha)


LOCAL_CHECK_PATHS = frozenset(('', 'build.json', SEARCH_INDEX, CORPUS, 'rss.xml', 'api/v1/corpus'))
PUBLIC_ORIGIN = 'https://polradar.fr/'


def log_https_failure(path, outcome, *, status=None, timeout=None, curl_exit=None):
    entry = {'event': 'deployment-https-check', 'outcome': outcome}
    if path in LOCAL_CHECK_PATHS:
        entry['url'] = PUBLIC_ORIGIN + path
    if status is not None:
        entry['httpStatus'] = status
    if timeout is not None:
        entry['timeoutSeconds'] = timeout
    if curl_exit is not None:
        entry['curlExit'] = curl_exit
    try:
        print(json.dumps(entry), flush=True)
    except OSError:
        # A logging failure must never replace a failed check or prevent its retry.
        pass


def check_live(sha, *, segmented=False):
    """Check the local Apache TLS vhost, without disabling certificate validation."""
    marker = local_json('build.json', 8192)
    if not isinstance(marker, dict):
        log_https_failure('build.json', 'invalid-manifest')
        raise ValueError('Live manifest must be an object')
    if marker.get('sourceCommit') != sha:
        log_https_failure('build.json', 'revision-mismatch')
        raise ValueError('Live commit mismatch')
    try:
        hashes = surface_hashes(marker)
    except ValueError:
        log_https_failure('build.json', 'invalid-fingerprints')
        raise
    if not hashes:
        local_request('', MAX_FILE)
    for name in ('index.html', SEARCH_INDEX, CORPUS, 'rss.xml') if hashes else ():
        path = name.removesuffix('index.html')
        limit = MAX_CORPUS if name == CORPUS else file_limit(name, segmented=segmented)
        with tempfile.TemporaryFile() as response:
            local_request(path, limit, response)
            response.seek(0)
            if digest_stream(response) != hashes[name]:
                log_https_failure(path, 'fingerprint-mismatch')
                raise ValueError(f'Live public surface mismatch: {name}')


def local_request(path, limit, output=subprocess.PIPE, *, timeout=LOCAL_REQUEST_TIMEOUT):
    try:
        return subprocess.run([
            '/usr/bin/curl', '--fail', '--silent', '--show-error',
            '--proto', '=https', '--max-time', str(timeout), '--max-filesize', str(limit),
            '--resolve', 'polradar.fr:443:127.0.0.1',
            '--write-out', '%{stderr}\npolradar-http=%{http_code}\n',
            PUBLIC_ORIGIN + path,
        ], stdout=output, stderr=subprocess.PIPE, check=True, timeout=timeout + 2).stdout
    except subprocess.TimeoutExpired:
        log_https_failure(path, 'timeout', timeout=timeout + 2)
        raise
    except subprocess.CalledProcessError as error:
        # Keep only curl's numeric write-out footer. Never emit stderr, stdout or argv.
        match = re.search(rb'\npolradar-http=([1-5][0-9]{2})\n\Z', error.stderr or b'')
        status = int(match[1]) if match else None
        outcome = {28: 'timeout', 22: 'http-error'}.get(error.returncode, 'curl-error')
        log_https_failure(path, outcome, status=status,
                          timeout=timeout if outcome == 'timeout' else None, curl_exit=error.returncode)
        raise
    except OSError:
        log_https_failure(path, 'curl-unavailable')
        raise


def local_json(path, limit, *, timeout=LOCAL_REQUEST_TIMEOUT):
    raw = local_request(path, limit, timeout=timeout)
    try:
        return json.loads(raw)
    except (ValueError, RecursionError):
        log_https_failure(path, 'invalid-json')
        raise


def reader_requirements(release):
    required = {}
    for name, budget in READER_BUDGETS.items():
        path = release / name
        if path.is_file():
            size = path.stat().st_size
            if size > budget.legacy:
                required[name] = size
    return required


def partition_reader_revision(required, *, timeout=LOCAL_REQUEST_TIMEOUT):
    response = local_json('api/v1/corpus', 32768, timeout=timeout)
    if not isinstance(response, dict):
        log_https_failure('api/v1/corpus', 'invalid-reader-contract')
        raise ValueError('Active service has no partitioned corpus reader')
    data = response.get('donnees')
    revision = response.get('revisionDuSite')
    service = response.get('revisionDuService')
    if (not isinstance(data, dict) or type(data.get('versionTransportCorpus')) is not int
            or data['versionTransportCorpus'] != 1 or response.get('sansResultat') is not False
            or not isinstance(service, str) or not SHA.fullmatch(service)
            or not isinstance(revision, str) or not SHA.fullmatch(revision)):
        log_https_failure('api/v1/corpus', 'invalid-reader-contract')
        raise ValueError('Active service has no partitioned corpus reader')
    for name, size in required.items():
        limit = data.get(READER_BUDGETS[name].capability)
        if type(limit) is not int or limit < size:
            log_https_failure('api/v1/corpus', 'reader-capacity')
            raise ValueError(f'Active service cannot read {name}')
    return revision


def check_live_partitioned(sha, *, required, segmented=False):
    if segmented:
        check_live(sha, segmented=True)
    else:
        check_live(sha)
    if partition_reader_revision(required, timeout=CORPUS_ACTIVATION_TIMEOUT) != sha:
        log_https_failure('api/v1/corpus', 'revision-mismatch')
        raise ValueError('Live service reads a different edition')


class PublicationPaused(ValueError):
    """A verified electoral window holds the currently served edition."""


def check_activation_window(document_root, release, state_root, now=None):
    now = now or datetime.now(timezone.utc)
    allowed = {'www.legifrance.gouv.fr', 'www.conseil-constitutionnel.fr',
               'www.commission-des-sondages.fr', 'www.interieur.gouv.fr'}
    paths = [state_root / 'fenetres-sondages.json']
    for root in (document_root, release):
        calendar = root / 'api/fenetres-sondages.json'
        if (root / 'api/contrat-donnees.json').exists() and not calendar.is_file():
            raise ValueError('Calendrier manquant dans une édition versionnée')
        paths.append(calendar)
    def official_source(value):
        source = urllib.parse.urlsplit(value)
        if source.scheme != 'https' or source.netloc not in allowed or not source.path.strip('/'):
            raise ValueError('Source du calendrier invalide')
        return value

    def instant(value):
        if not isinstance(value, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z', value):
            raise ValueError('Date de publication invalide')
        return datetime.strptime(value, '%Y-%m-%dT%H:%M:%SZ').replace(tzinfo=timezone.utc)

    def resumptions(rows):
        if not isinstance(rows, list):
            raise ValueError('Reprises électorales invalides')
        result = {}
        for row in rows:
            name = row['id']
            if not isinstance(name, str) or not re.fullmatch(r'presidentielle-[0-9]{4}-[12]', name) or name in result:
                raise ValueError('Reprise électorale invalide')
            result[name] = (instant(row['apres']), official_source(row['source']))
        return result

    calendars = []
    for path in paths:
        if not path.exists():
            calendars.append({'fenetres': []})
            continue
        with path.open('rb') as stream:
            raw = stream.read(65537)
        if len(raw) > 65536:
            raise ValueError('Calendrier trop volumineux')
        rules = json.loads(raw)
        if type(rules.get('version')) is not int or rules['version'] != 1 or not isinstance(rules.get('fenetres'), list):
            raise ValueError('Calendrier de publication invalide')
        calendars.append(rules)
    operator = resumptions(calendars[0].get('reprises', []))
    staged = resumptions(calendars[-1].get('reprises', []))
    for calendar in calendars:
        seen = set()
        for window in calendar['fenetres']:
            official_source(window['source'])
            start, end = instant(window['debut']), instant(window['fin'])
            if end <= start:
                raise ValueError('Fenêtre vide')
            if window.get('repriseManuelle'):
                name = window.get('id')
                if (not isinstance(name, str) or not re.fullmatch(r'presidentielle-[0-9]{4}-[12]', name)
                        or name in seen or end != instant('9999-12-31T23:59:59Z')):
                    raise ValueError('Fenêtre conservatoire invalide')
                seen.add(name)
                confirmation = staged.get(name)
                if confirmation and operator.get(name) == confirmation:
                    end = confirmation[0]
                    if end <= start:
                        raise ValueError('Reprise antérieure au gel')
            if start <= now < end:
                raise PublicationPaused('Édition électorale gelée')



def retain_failed_activation(release, sha):
    # The private directory also reserves the single automatic retry for this SHA.
    if release.name != sha or local_release(release.parent, sha) is None:
        return
    rejected = release.parent / ('.rejected-' + sha)
    try:
        rejected.mkdir(mode=0o700)
    except FileExistsError:
        return
    except OSError:
        print('Retry preparation interrupted; operator review required.', flush=True)
        return
    try:
        os.rename(release, rejected / 'release')
    except OSError:
        print('Retry preparation interrupted; operator review required.', flush=True)
        return
    print(f'Activation of {sha} rolled back; one scheduled retry allowed.', flush=True)


def activate(document_root, release, state_root, sha, verify=check_live, *,
             retry_failed_check=False):
    check_activation_window(document_root, release, state_root)
    previous_link = os.readlink(document_root) if document_root.is_symlink() else None
    backup = state_root / 'original-document-root'
    if previous_link is None and (not document_root.is_dir() or backup.exists()):
        raise ValueError('Document root needs operator review')
    temporary_link = document_root.parent / f'.polradar-switch-{os.getpid()}'
    if os.path.lexists(temporary_link):
        raise ValueError('Stale activation path')
    checking = False
    try:
        temporary_link.symlink_to(release, target_is_directory=True)
        if previous_link is None:
            os.rename(document_root, backup)
        os.replace(temporary_link, document_root)
        checking = True
        verify(sha)
    except Exception as error:
        if previous_link is not None:
            rollback = document_root.parent / f'.polradar-rollback-{os.getpid()}'
            rollback.symlink_to(previous_link, target_is_directory=True)
            os.replace(rollback, document_root)
            if retry_failed_check and checking and isinstance(error, subprocess.SubprocessError):
                active = document_root.resolve()
                rejected = release.resolve()
                if (active.is_dir() and not active.is_relative_to(rejected)
                        and not rejected.is_relative_to(active)):
                    retain_failed_activation(release, sha)
        elif backup.is_dir():
            if document_root.is_symlink():
                document_root.unlink()
            os.rename(backup, document_root)
        raise
    finally:
        if temporary_link.is_symlink():
            temporary_link.unlink()


def local_release(releases, sha):
    path = releases / sha
    try:
        info = path.lstat()
        if (not stat.S_ISDIR(info.st_mode) or info.st_dev != releases.stat().st_dev
                or info.st_uid != os.geteuid()):
            return None
        with os.fdopen(os.open(path / 'build.json', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), 'rb') as stream:
            marker = os.fstat(stream.fileno())
            if not stat.S_ISREG(marker.st_mode) or marker.st_size > 65536:
                return None
            data = json.loads(stream.read(65537))
        if isinstance(data, dict) and data.get('sourceCommit') == sha:
            return info
    except (OSError, ValueError):
        return None
    return None


def record_success(state, releases, sha):
    checkpoint = state / 'last-success.json'
    previous = []
    try:
        saved = json.loads(checkpoint.read_text())
        if isinstance(saved, dict):
            previous.append(saved.get('sourceCommit'))
            if isinstance(saved.get('rollback'), list):
                previous.extend(saved['rollback'])
    except (FileNotFoundError, ValueError):
        pass
    # Bootstrap from the previous deployer's success records.
    try:
        with (state / 'deploy.log').open('rb') as log:
            log.seek(max(0, os.fstat(log.fileno()).st_size - 256 * 1024))
            previous.extend(item.decode('ascii') for item in reversed(DEPLOYED.findall(log.read(256 * 1024))))
    except FileNotFoundError:
        pass
    rollback = []
    for old in previous:
        if (isinstance(old, str) and SHA.fullmatch(old) and old != sha
                and old not in rollback and local_release(releases, old) is not None):
            rollback.append(old)
            if len(rollback) == 2:
                break
    fd, temporary = tempfile.mkstemp(prefix='.last-success-', dir=state)
    try:
        with os.fdopen(fd, 'w') as stream:
            stream.write(json.dumps({'sourceCommit': sha, 'rollback': rollback}) + '\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, checkpoint)
    finally:
        Path(temporary).unlink(missing_ok=True)
    return rollback


def has_segmented_assets(release):
    return any(name in {SEGMENTS_MANIFEST, SEGMENTS_BUNDLE} or name.startswith(SEGMENT_ASSET_PREFIX)
               for asset in release['assets'] if isinstance(name := asset.get('name'), str))


def complete_release_assets(repository, release):
    if len(release['assets']) < 100:
        return release
    release_id = release['id']
    if type(release_id) is not int or release_id <= 0:
        raise ValueError('Invalid release identity')
    assets = []
    for page in range(1, MAX_RELEASE_ASSETS // 100 + 2):
        batch = api(repository, f'releases/{release_id}/assets?per_page=100&page={page}')
        if not isinstance(batch, list) or len(batch) > 100:
            raise ValueError('Invalid release asset page')
        assets.extend(batch)
        if len(assets) > MAX_RELEASE_ASSETS:
            raise ValueError('Too many release assets')
        if len(batch) < 100:
            return {**release, 'assets': assets}
    raise ValueError('Incomplete release asset inventory')


def checked_asset(assets, base, name, limit):
    matches = [asset for asset in assets if asset.get('name') == name]
    if len(matches) != 1:
        raise ValueError('Missing or duplicate release asset')
    asset = matches[0]
    size, digest = asset.get('size'), asset.get('digest')
    if (asset.get('state') != 'uploaded' or type(size) is not int or not 0 < size <= limit
            or asset.get('browser_download_url') != f'{base}/{name}'
            or not isinstance(digest, str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', digest)):
        raise ValueError('Invalid release asset metadata')
    return asset


def checked_download(asset):
    raw = download(asset['browser_download_url'], asset['size'])
    if len(raw) != asset['size'] or 'sha256:' + hashlib.sha256(raw).hexdigest() != asset['digest']:
        raise ValueError('GitHub asset checksum or size mismatch')
    return raw


def verify_site_attestation(raw, bundle, repository, sha):
    with tempfile.TemporaryDirectory(prefix='polradar-attestation-') as directory:
        manifest_path = Path(directory) / SEGMENTS_MANIFEST
        bundle_path = Path(directory) / SEGMENTS_BUNDLE
        manifest_path.write_bytes(raw)
        bundle_path.write_bytes(bundle)
        subprocess.run(
            ['/usr/bin/gh', 'attestation', 'verify', str(manifest_path), '--bundle', str(bundle_path),
             '--hostname', 'github.com', '--repo', repository,
             '--signer-workflow', f'{repository}/.github/workflows/site.yml',
             '--source-ref', 'refs/heads/main', '--source-digest', sha, '--deny-self-hosted-runners'],
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            check=True, timeout=45,
        )


def verified_segments(repository, sha, release):
    assets = release['assets']
    names = {asset.get('name') for asset in assets}
    if names & {'site.tar.gz', 'site.sha256'}:
        raise ValueError('Mixed release transport formats')
    base = f'https://github.com/{repository}/releases/download/site-{sha}'
    raw = checked_download(checked_asset(assets, base, SEGMENTS_MANIFEST, MAX_SEGMENTS_MANIFEST))
    segments = parse_segments(raw, sha)
    bundle = checked_download(checked_asset(assets, base, SEGMENTS_BUNDLE, MAX_SEGMENTS_BUNDLE))
    verify_site_attestation(raw, bundle, repository, sha)
    declared = {entry['file'] for entry in segments}
    if {name for name in names if isinstance(name, str) and name.startswith(SEGMENT_ASSET_PREFIX)} != declared:
        raise ValueError('Unattested segment inventory')
    locations = {}
    for entry in segments:
        name = entry['file']
        asset = checked_asset(assets, base, name, SEGMENT_MAX_ARCHIVE)
        if asset['size'] != entry['bytes'] or asset['digest'] != 'sha256:' + entry['sha256']:
            raise ValueError('Attested segment metadata mismatch')
        locations[name] = asset['browser_download_url']
    return segments, locations


def segment_cache(state, segments):
    location = state / 'segment-cache'
    try:
        location.mkdir(mode=0o700, exist_ok=True)
        info = location.lstat()
        if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
            return None
        wanted = {entry['sha256'] for entry in segments}
        for item in location.iterdir():
            if (FINGERPRINT.fullmatch(item.name) and item.name not in wanted) or item.name.startswith('.incoming-'):
                item.unlink()
        return location
    except OSError:
        return None


def load_release_segment(entry, url, cache):
    path = cache / entry['sha256'] if cache is not None else None
    if path is not None:
        try:
            cached = read_local_asset(path, entry['bytes'])
            verify_segment(entry, cached)
            return cached
        except (OSError, ValueError):
            pass
    raw = download(url, entry['bytes'])
    verify_segment(entry, raw)
    if path is not None:
        try:
            # Caching is opportunistic. Keep room for spooling, extraction and corpus assembly.
            if shutil.disk_usage(cache).free >= 3 * entry['expandedBytes'] + MAX_CORPUS + len(raw):
                fd, temporary = tempfile.mkstemp(prefix='.incoming-', dir=cache)
                try:
                    with os.fdopen(fd, 'wb') as output:
                        output.write(raw)
                    os.replace(temporary, path)
                finally:
                    Path(temporary).unlink(missing_ok=True)
        except OSError:
            pass
    return raw


@contextmanager
def prefetch_segments(segments, load):
    """Overlap bounded reads only. Extraction stays in signed manifest order."""
    pending = deque()
    offset = 0
    with ThreadPoolExecutor(max_workers=3) as pool:
        def take(entry):
            nonlocal offset
            reserved = sum(item['bytes'] for item, _ in pending)
            while offset < len(segments) and len(pending) < 3:
                item = segments[offset]
                if reserved + item['bytes'] > SEGMENT_MAX_ARCHIVE:
                    break
                pending.append((item, pool.submit(load, item)))
                reserved += item['bytes']
                offset += 1
            if not pending or pending[0][0] is not entry:
                raise ValueError('Unexpected segment order or size')
            return pending.popleft()[1].result()

        yield take


def release_ref_matches(repository, sha):
    tag = f'site-{sha}'
    reference = api(repository, f'git/ref/tags/{tag}')
    target = reference['object']
    return (reference['ref'] == f'refs/tags/{tag}'
            and target['type'] == 'commit' and target['sha'] == sha)


def verified_archive(repository, sha):
    tag = f'site-{sha}'
    release = api(repository, f'releases/tags/{tag}')
    if (release.get('tag_name') != tag or release.get('target_commitish') != sha
            or release.get('draft') is not False or release.get('prerelease') is not False):
        return False
    release = complete_release_assets(repository, release)
    if has_segmented_assets(release):
        verified_segments(repository, sha, release)
        return release_ref_matches(repository, sha)
    digests = {}
    url = f'https://github.com/{repository}/releases/download/{tag}'
    for name, ceiling in (('site.tar.gz', PARTITIONED_MAX_ARCHIVE), ('site.sha256', 1024)):
        matches = [asset for asset in release['assets'] if asset.get('name') == name]
        if len(matches) != 1:
            return False
        asset = matches[0]
        digest = asset.get('digest')
        size = asset.get('size')
        if (asset.get('state') != 'uploaded' or type(size) is not int or not 0 < size <= ceiling
                or asset.get('browser_download_url') != f'{url}/{name}'
                or not isinstance(digest, str) or not re.fullmatch(r'sha256:[0-9a-f]{64}', digest)):
            return False
        digests[name] = digest.removeprefix('sha256:')
    checksum = download(f'{url}/site.sha256', 1024)
    if (hashlib.sha256(checksum).hexdigest() != digests['site.sha256']
            or checksum.strip() != f"{digests['site.tar.gz']}  site.tar.gz".encode('ascii')):
        return False
    return release_ref_matches(repository, sha)


def mount_locations():
    # Linux exposes bind mounts as well as mounts on different devices here.
    for line in Path('/proc/self/mountinfo').read_text().splitlines():
        mountpoint = line.split(' ', 5)[4]
        yield Path(re.sub(r'\\([0-7]{3})', lambda match: chr(int(match[1], 8)), mountpoint))


def prune_releases(repository, document_root, releases, sha, rollback):
    if len(rollback) != 2:
        print('Retention: skipped; fewer than two local rollback releases.', flush=True)
        return
    if not shutil.rmtree.avoids_symlink_attacks or releases.resolve(strict=True) != releases:
        return
    active = releases / sha
    if not document_root.is_symlink() or document_root.resolve(strict=True) != active:
        return
    keep = {sha, *rollback}
    protected = [local_release(releases, item) for item in keep]
    if any(info is None for info in protected):
        return
    cutoff = min(info.st_mtime_ns for info in protected)
    for path in sorted(releases.iterdir()):
        if path.name in keep or not SHA.fullmatch(path.name):
            continue
        info = local_release(releases, path.name)
        if info is None or info.st_mtime_ns >= cutoff:
            continue
        try:
            archived = verified_archive(repository, path.name)
        except (OSError, HTTPException, ValueError, AttributeError, KeyError, TypeError, subprocess.SubprocessError):
            archived = False
        if not archived:
            print(f'Retention: kept {path.name}; GitHub archive could not be verified.', flush=True)
            continue
        # Recheck live references after the network calls, immediately before removing a directory.
        if not document_root.is_symlink() or document_root.resolve(strict=True) != active:
            return
        aliases = (link.resolve() for folder in (document_root.parent, releases)
                   for link in folder.iterdir() if link.is_symlink())
        if any(location == path or path in location.parents for location in (*mount_locations(), *aliases)):
            continue
        latest = local_release(releases, path.name)
        if latest is not None and os.path.samestat(info, latest) and info.st_ctime_ns == latest.st_ctime_ns:
            shutil.rmtree(path)
            print(f'Retention: removed {path.name}; GitHub archive verified.', flush=True)
    print(f'Retention: completed for {sha}.', flush=True)


def release_hint(repository):
    """A public redirect is only a wake-up hint. Never follow it or deploy from it."""
    connection = HTTPSConnection('github.com', timeout=6)
    try:
        connection.request('HEAD', f'/{repository}/releases/latest', headers={
            'User-Agent': 'Polradar-Public-Deployer/1', 'Cache-Control': 'no-cache',
        })
        response = connection.getresponse()
        prefix = f'https://github.com/{repository}/releases/tag/site-'
        location = response.getheader('Location') or ''
        if response.status == 302 and location.startswith(prefix):
            sha = location[len(prefix):]
            if SHA.fullmatch(sha):
                return sha
    except (OSError, HTTPException):
        pass
    finally:
        connection.close()
    return None


def scheduled_poll(repository, current, state, now):
    # The original five-minute check also covers stale redirects and outages.
    if now.minute % 5 == 0:
        return True
    hint = release_hint(repository)
    if not hint or (current.is_file() and json.loads(current.read_bytes()).get('sourceCommit') == hint):
        return False
    # Do not keep retrying an unready or rejected release every minute.
    marker = state / 'early-poll'
    key = hint.encode('ascii')
    try:
        if read_local_asset(marker, 128) == key:
            return False
    except FileNotFoundError:
        pass
    fd, temporary = tempfile.mkstemp(prefix='.early-', dir=state)
    try:
        with os.fdopen(fd, 'wb') as stream:
            stream.write(key)
        os.replace(temporary, marker)
    finally:
        Path(temporary).unlink(missing_ok=True)
    return True


def synchronize(args):
    if not re.fullmatch(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', args.repository):
        raise ValueError('Invalid repository')
    state = Path(args.state_root).resolve()
    state.mkdir(parents=True, exist_ok=True, mode=0o700)
    state.chmod(0o700)
    with (state / 'deployment.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        started = time.monotonic()
        document_root = Path(args.document_root).absolute()
        current = document_root / 'build.json'
        if getattr(args, 'scheduled', False) and not scheduled_poll(
                args.repository, current, state, datetime.now(timezone.utc)):
            return
        release = api(args.repository, 'releases/latest')
        tag = release.get('tag_name', '')
        if not re.fullmatch(r'site-[0-9a-f]{40}', tag):
            raise ValueError('Invalid release tag')
        sha = tag.removeprefix('site-')
        if release.get('draft') or release.get('prerelease') or not SHA.fullmatch(sha):
            raise ValueError('Invalid release tag')
        if current.is_file() and json.loads(current.read_text()).get('sourceCommit') == sha:
            return
        main = api(args.repository, 'commits/main')['sha']
        if main != sha:
            print('Waiting for a validated release of current main.')
            return
        # GitHub's success filter can omit a run whose conclusion is already recorded.
        runs = api(args.repository, f'actions/workflows/site.yml/runs?head_sha={sha}&per_page=10')['workflow_runs']
        if not any(
            run.get('head_sha') == sha and run.get('head_branch') == 'main'
            and run.get('event') == 'push' and run.get('status') == 'completed'
            and run.get('conclusion') == 'success'
            for run in runs
        ):
            raise ValueError('Successful main workflow missing')
        releases = Path(args.releases_root).absolute()
        target = releases / sha
        # A completed release is never overwritten. Avoid downloading it again.
        if os.path.lexists(target):
            raise ValueError('Release directory already exists; operator review required')
        release = complete_release_assets(args.repository, release)
        segmented = has_segmented_assets(release)
        if segmented:
            if release.get('target_commitish') != sha or not release_ref_matches(args.repository, sha):
                raise ValueError('Release commit mismatch')
            segments, locations = verified_segments(args.repository, sha, release)
            cache = segment_cache(state, segments)
        else:
            assets = {item['name']: item for item in release['assets']}
            if not {'site.tar.gz', 'site.sha256'}.issubset(assets):
                raise ValueError('Release assets missing')
            if assets['site.tar.gz']['size'] > PARTITIONED_MAX_ARCHIVE or assets['site.sha256']['size'] > 1024:
                raise ValueError('Release asset too large')
            checksum = download(assets['site.sha256']['browser_download_url'], 1024).decode('ascii').strip()
            if not re.fullmatch(r'[0-9a-f]{64}  site\.tar\.gz', checksum):
                raise ValueError('Invalid checksum format')
            archive = download(assets['site.tar.gz']['browser_download_url'], PARTITIONED_MAX_ARCHIVE)
            if hashlib.sha256(archive).hexdigest() != checksum[:64]:
                raise ValueError('Release checksum mismatch')
        releases.mkdir(parents=True, exist_ok=True, mode=0o755)
        releases.chmod(0o755)
        verified = time.monotonic()
        temporary = Path(tempfile.mkdtemp(prefix='.incoming-', dir=releases))
        try:
            if segmented:
                def load_segment(entry):
                    return load_release_segment(entry, locations[entry['file']], cache)

                with prefetch_segments(segments, load_segment) as take:
                    extract_segmented(segments, temporary, sha, take)
            else:
                extract_static(archive, temporary, sha)
            extracted = time.monotonic()
            temporary.chmod(0o755)
            required = reader_requirements(temporary)
            needs_reader = (temporary / CORPUS).stat().st_size > MAX_FILE or bool(required)
            check_activation_window(document_root, temporary, state)
            if api(args.repository, 'commits/main')['sha'] != sha:
                print('Main changed during preparation. Waiting for the current release.')
                return
            if needs_reader:
                if not current.is_file():
                    raise ValueError('Active service reads a different edition')
                if partition_reader_revision(required) != json.loads(current.read_text()).get('sourceCommit'):
                    log_https_failure('api/v1/corpus', 'revision-mismatch')
                    raise ValueError('Active service reads a different edition')
            os.rename(temporary, target)
            verify = partial(check_live_partitioned, required=required) if needs_reader else check_live
            if segmented:
                verify = partial(verify, segmented=True)
            try:
                prepared = time.monotonic()
                activate(document_root, target, state, sha, verify=verify,
                         retry_failed_check=True)
            except PublicationPaused:
                # The window began between the two checks, before the symlink switch.
                os.rename(target, temporary)
                raise
        finally:
            if temporary.exists():
                shutil.rmtree(temporary)
            # Preserve rejected completed releases for investigation; do not serve them.
        finished = time.monotonic()
        print(f'Deployed {sha}; local HTTPS checks passed.', flush=True)
        print(f'Timing: metadata={verified - started:.2f}s staging={extracted - verified:.2f}s '
              f'preflight={prepared - extracted:.2f}s switch_and_verify={finished - prepared:.2f}s '
              f'total={finished - started:.2f}s', flush=True)
        try:
            rollback = record_success(state, releases, sha)
            prune_releases(args.repository, document_root, releases, sha, rollback)
        except Exception as error:
            # A retention error cannot undo a publication already verified over HTTPS.
            print(f'Retention interrupted ({type(error).__name__}).', flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--scheduled', action='store_true', help='Use the minute cron schedule.')
    parser.add_argument('--repository', default='bluetouff/polradar')
    parser.add_argument('--document-root', default='@@SITE@@')
    parser.add_argument('--state-root', default=str(Path.home() / '.local/share/polradar'))
    parser.add_argument('--releases-root', default='@@RELEASES@@')
    args = parser.parse_args()
    if not all(Path(p).is_absolute() for p in (args.document_root, args.releases_root)):
        parser.error('Configure the document and release directories before installation.')
    try:
        synchronize(args)
    except Exception as error:
        # GitHub redirects can contain signed URLs: never print exception messages.
        print(f'Deployment rejected ({type(error).__name__}). Previous version retained.')
        raise SystemExit(1) from None


if __name__ == '__main__':
    main()
