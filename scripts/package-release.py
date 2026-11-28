"""Package only built static files; no checkout, dependencies or credentials."""
import argparse
import gzip
import hashlib
import io
import json
import os
import pathlib
import re
import tarfile
import tempfile
from corpus_transport import prepare
from package_segments import package_segmented
from release_capacity import DEPLOY as deployment, SEGMENT_FILL, capacity_data, growth, measure, report


def add_generated(bundle, name, contents):
    entry = tarfile.TarInfo(name)
    entry.size = len(contents)
    entry.mode = 0o644
    bundle.addfile(entry, io.BytesIO(contents))


def package_archive(files, members, partitioned, target):
    profile = deployment['archive_budget'](partitioned)
    with tempfile.NamedTemporaryFile(dir=target) as pending:
        with (
            gzip.GzipFile(filename='', fileobj=pending, mode='wb', mtime=0) as compressed,
            tarfile.open(fileobj=compressed, mode='w', format=tarfile.USTAR_FORMAT) as bundle,
        ):
            if partitioned:
                marker = deployment['CORPUS_PARTS_MANIFEST']
                add_generated(bundle, marker, members.pop(marker))
            for name, path in files:
                entry = tarfile.TarInfo(name)
                entry.size = path.stat().st_size
                entry.mode = 0o644
                with path.open('rb') as source:
                    bundle.addfile(entry, source)
            for name, contents in sorted(members.items()):
                add_generated(bundle, name, contents)
        pending.seek(0)
        return pending.read(profile.compressed + 1)


def package_site(files, members, partitioned, target, expected_sha, segmented):
    with tempfile.TemporaryDirectory(prefix='.site-package-', dir=target) as staging, tempfile.TemporaryDirectory(prefix='polradar-package-') as checked:
        pending = pathlib.Path(staging)
        if segmented:
            manifest, segments, capacity = package_segmented(files, members, pending, expected_sha)
            deployment['extract_release'](manifest, pathlib.Path(checked), expected_sha)
            assets = [*(entry['file'] for entry in segments), manifest.name]
        else:
            raw = package_archive(files, members, partitioned is not None, target)
            deployment['extract_static'](raw, pathlib.Path(checked), expected_sha)
            capacity = measure(raw, expected_sha)
            (pending / 'site.tar.gz').write_bytes(raw)
            (pending / 'site.sha256').write_text(f'{hashlib.sha256(raw).hexdigest()}  site.tar.gz\n', encoding='ascii')
            assets = ['site.tar.gz', 'site.sha256']
        data, summary = summarize_capacity(capacity, expected_sha, partitioned)
        (pending / 'site-capacity.json').write_text(json.dumps(data, indent=2) + '\n', encoding='utf-8')
        for name in (*assets, 'site-capacity.json'):
            (pending / name).replace(target / name)
        return summary


def summarize_capacity(capacity, expected_sha, partitioned):
    budgets = list(capacity[0])
    if partitioned:
        budgets.append(('Corpus reconstitué (octets)', partitioned['bytes'], deployment['MAX_CORPUS']))
    for label, used, limit in budgets:
        if label in SEGMENT_FILL:
            if used > limit:
                raise ValueError(f'{label}: plafond de segment dépassé.')
            continue  # A packed segment can fill up. Monitor the remaining room for more segments.
        ratio = used / limit
        if used >= limit:
            raise ValueError(f'{label}: plafond de publication atteint ({ratio:.1%}).')
        if ratio >= .95:
            print(f'::warning::{label}: risque critique, {ratio:.1%} du plafond de publication.')
        elif ratio >= .85:
            print(f'::warning::{label}: action préventive, {ratio:.1%} du plafond de publication.')
        elif ratio >= .70:
            print(f'::notice::{label}: surveillance, {ratio:.1%} du plafond de publication.')
    data = capacity_data(capacity, expected_sha)
    summary_text = report(capacity) + '\n' + growth(data, os.environ.get('POLRADAR_CAPACITY_BASELINE'))
    if partitioned:
        data['corpusTransport'] = {
            'version': 1, 'bytes': partitioned['bytes'],
            'limit': deployment['MAX_CORPUS'],
            'parts': len(partitioned['partitions']),
            'partLimit': deployment['MAX_CORPUS_PART'],
            'maxParts': deployment['MAX_CORPUS_PARTS'],
        }
        summary_text += (
            f"\nCorpus reconstitué : {partitioned['bytes']:,} octets, "
            f"{len(partitioned['partitions'])} partitions vérifiées.\n"
        )
    return data, summary_text


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--format', choices=('legacy', 'partitioned', 'segmented'), default='legacy')
args = parser.parse_args()
root = pathlib.Path('dist')
verification_file = os.environ.get('GSC_VERIFICATION_FILE', '')
if verification_file:
    if not re.fullmatch(r'google[0-9a-f]{16}\.html', verification_file):
        raise ValueError('Invalid Search Console verification filename')
    if (root / verification_file).exists():
        raise ValueError('Search Console verification filename already in build')
target = pathlib.Path('artifacts')
target.mkdir(exist_ok=True)
manifest = json.loads((root / 'build.json').read_text(encoding='utf-8'))
expected_sha = os.environ.get('GITHUB_SHA') or manifest['sourceCommit']
files = []
for path in sorted(root.rglob('*')):
    if path.is_symlink():
        raise ValueError('Symbolic link in build')
    if path.is_file():
        name = path.relative_to(root).as_posix()
        if name == deployment['CORPUS_PARTS_MANIFEST'] or name.startswith(deployment['CORPUS_PARTS_PREFIX']):
            raise ValueError('Reserved corpus transport path in build')
        files.append((name, path))
members = {}
partitioned = None
if args.format in {'partitioned', 'segmented'}:
    path = root / deployment['CORPUS']
    hashes = deployment['surface_hashes'](manifest)
    members, partitioned = prepare(path, expected_sha, hashes.get(deployment['CORPUS']))
    files = [(name, path) for name, path in files if name != deployment['CORPUS']]
if verification_file:
    members[verification_file] = ('google-site-verification: ' + verification_file).encode('ascii')

summary_text = package_site(files, members, partitioned, target, expected_sha, args.format == 'segmented')
print(summary_text)
if summary := os.environ.get('GITHUB_STEP_SUMMARY'):
    with open(summary, 'a', encoding='utf-8') as output:
        output.write('\n' + summary_text)
print('Static release packaged with SHA-256 checksums.')
