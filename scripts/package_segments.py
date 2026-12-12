"""Write deterministic, independently reusable static site segments."""
from collections import Counter, defaultdict
import gzip
import hashlib
import io
import json
import tarfile

from release_capacity import DEPLOY


def tar_size(content_size):
    return tarfile.BLOCKSIZE * (1 + (content_size + tarfile.BLOCKSIZE - 1) // tarfile.BLOCKSIZE)


def padded_size(size):
    total = size + 2 * tarfile.BLOCKSIZE
    return tarfile.RECORDSIZE * ((total + tarfile.RECORDSIZE - 1) // tarfile.RECORDSIZE)


def chunks(members, budget):
    size = 0
    current = []
    for member in members:
        occupied = tar_size(member[3])
        if padded_size(occupied) > budget.expanded:
            raise ValueError(f'Member cannot fit in a segment: {member[0]}')
        if padded_size(size + occupied) > budget.expanded or len(current) >= budget.members:
            yield current, padded_size(size)
            size, current = 0, []
        current.append(member)
        size += occupied
    if current:
        yield current, padded_size(size)


def package_segmented(files, generated, target, expected_sha):
    budget = DEPLOY['segment_budget']()
    groups = defaultdict(list)
    for name, path in files:
        groups[DEPLOY['segment_family'](name)].append((name, path, None, path.stat().st_size))
    for name, data in generated.items():
        groups[DEPLOY['segment_family'](name)].append((name, None, data, len(data)))

    segments = []
    digests = set()
    counts = Counter()
    sizes = Counter()
    duplicate_bytes = 0
    largest = ('', -1)
    largest_general = 0
    search_size = 0
    reader_sizes = Counter()
    totals = Counter()
    for family, members in sorted(groups.items()):
        members.sort(key=lambda member: member[0])
        group = family or 'Racine'
        for index, (section, expanded) in enumerate(chunks(members, budget)):
            if len(segments) >= DEPLOY['MAX_SEGMENTS']:
                raise ValueError('Too many segments')
            name = DEPLOY['segment_name'](family, index)
            output = target / name
            with (
                output.open('xb') as raw,
                gzip.GzipFile(filename='', fileobj=raw, mode='wb', mtime=0) as compressed,
                tarfile.open(fileobj=compressed, mode='w', format=tarfile.USTAR_FORMAT) as bundle,
            ):
                for member, source, data, size in section:
                    if size > DEPLOY['file_limit'](member, segmented=True):
                        raise ValueError(f'Static file too large: {member}')
                    entry = tarfile.TarInfo(member)
                    entry.size = size
                    entry.mode = 0o644
                    with (source.open('rb') if source is not None else io.BytesIO(data)) as contents:
                        bundle.addfile(entry, contents)
                        contents.seek(0)
                        digest = DEPLOY['digest_stream'](contents)
                    if digest in digests:
                        duplicate_bytes += size
                    digests.add(digest)
                    counts[group] += 1
                    sizes[group] += size
                    if member == DEPLOY['SEARCH_INDEX']:
                        search_size = size
                    elif member in DEPLOY['READER_BUDGETS']:
                        reader_sizes[member] = size
                    else:
                        largest_general = max(largest_general, size)
                    if size > largest[1]:
                        largest = (member, size)
            with output.open('rb') as raw:
                length = output.stat().st_size
                if length > budget.compressed:
                    raise ValueError('Compressed segment too large')
                digest = DEPLOY['digest_stream'](raw)
            segments.append({
                'file': name, 'family': family, 'sha256': digest,
                'bytes': length, 'expandedBytes': expanded, 'files': len(section),
            })
            totals.update(bytes=length, expanded=expanded, files=len(section))
            if (totals['bytes'] > DEPLOY['SEGMENTED_MAX_ARCHIVE']
                    or totals['expanded'] > DEPLOY['SEGMENTED_MAX_EXPANDED']
                    or totals['files'] > DEPLOY['SEGMENTED_MAX_FILES']):
                raise ValueError('Aggregate segmented release too large')

    manifest = target / DEPLOY['SEGMENTS_MANIFEST']
    manifest.write_text(json.dumps({'version': 1, 'sourceCommit': expected_sha, 'segments': segments},
                                   separators=(',', ':')) + '\n', encoding='utf-8')
    limits = [
        ('Archive gzip (octets)', totals['bytes'], DEPLOY['SEGMENTED_MAX_ARCHIVE']),
        ('TAR complet (octets)', totals['expanded'], DEPLOY['SEGMENTED_MAX_EXPANDED']),
        ('Fichiers', totals['files'], DEPLOY['SEGMENTED_MAX_FILES']),
        ('Plus grand fichier (octets)', largest[1], DEPLOY['file_limit'](largest[0], segmented=True)),
        ('Plus grand fichier courant (octets)', largest_general, DEPLOY['MAX_FILE']),
        ('Dossiers éditoriaux (octets)', reader_sizes[DEPLOY['DOSSIERS']], DEPLOY['file_limit'](DEPLOY['DOSSIERS'], segmented=True)),
        ('Relations documentaires (octets)', reader_sizes[DEPLOY['RELATIONS']], DEPLOY['file_limit'](DEPLOY['RELATIONS'], segmented=True)),
        ('Présentations anglaises (octets)', reader_sizes[DEPLOY['ENGLISH']], DEPLOY['file_limit'](DEPLOY['ENGLISH'], segmented=True)),
        ('Index statique de recherche (octets)', search_size, DEPLOY['SEGMENTED_MAX_SEARCH']),
        ('Segments', len(segments), DEPLOY['MAX_SEGMENTS']),
        ('Plus grand segment gzip (octets)', max(entry['bytes'] for entry in segments), budget.compressed),
        ('Plus grand segment TAR (octets)', max(entry['expandedBytes'] for entry in segments), budget.expanded),
        ('Plus grand segment (fichiers)', max(entry['files'] for entry in segments), budget.members),
    ]
    return manifest, segments, (
        limits, largest[0], [(name, counts[name], size) for name, size in sizes.most_common()],
        duplicate_bytes,
    )
