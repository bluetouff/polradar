#!/usr/bin/env python3
"""Rebuild private GoAccess reports and preserve qualified daily totals."""
from collections import Counter
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import gzip
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import re
import runpy
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
from zoneinfo import ZoneInfo

LOG_DIR = Path('@@STATS_LOG@@')
REPORT = Path('@@STATS_STATE@@/report.json')
RUNTIME = Path('@@RUNTIME@@')
GOACCESS = '/usr/bin/goaccess'
MAX_BYTES = 1024 * 1024 * 1024
MAX_NORMALIZED_LINE = 64 * 1024
COLLECTION_TIMEOUT_SECONDS = 280
MAX_REPORT_ROWS = 10000
MAX_DAY_ROWS = 100000
MAX_BATCH_DAYS = 64
PARIS = ZoneInfo('Europe/Paris')
HISTORY_DAYS = 365
PANELS = ('visitors', 'requests', 'static_requests', 'not_found', 'visit_time', 'referring_sites', 'browsers', 'status_codes')
UNUSED_PANELS = (
    'HOSTS', 'OS', 'VIRTUAL_HOSTS', 'REFERRERS', 'REMOTE_USER',
    'CACHE_STATUS', 'GEO_LOCATION', 'ASN', 'MIME_TYPE', 'TLS_TYPE', 'UTM_CAMPAIGNS',
)
APACHE_TIMESTAMP = re.compile(
    rb'^[^\s]+ [^\s]+ [^\s]+ \[([0-9]{2}/[A-Za-z]{3}/[0-9]{4}:'
    rb'[0-9]{2}:[0-9]{2}:[0-9]{2} [+-][0-9]{4})\] '
)
MONTHS = {name: index for index, name in enumerate(
    b'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(), 1
)}
EPOCH = datetime(1970, 1, 1)


class AccessLogLimitExceeded(ValueError):
    """The selected logs exceeded the decompressed byte limit."""


class UnsupportedLogTimestamp(ValueError):
    """Keep the original GoAccess parser for nonstandard log input."""


class UnsupportedDailyBatch(ValueError):
    """Keep the single report when a day cannot be aggregated independently."""


class CacheWarmup(Exception):
    def __init__(self, complete, expected):
        self.complete = complete
        self.expected = expected


@lru_cache(maxsize=4096)
def paris_timestamp(stamp):
    try:
        wall_time = datetime(
            int(stamp[7:11]), MONTHS[stamp[3:6]], int(stamp[:2]),
            int(stamp[12:14]), int(stamp[15:17]), int(stamp[18:20]),
        )
        hours, minutes = int(stamp[22:24]), int(stamp[24:26])
        if hours >= 24 or minutes >= 60:
            raise ValueError('Invalid timezone offset')
    except (ValueError, KeyError) as error:
        raise UnsupportedLogTimestamp from error
    elapsed = wall_time - EPOCH
    offset = (60 * hours + minutes) * 60
    seconds = elapsed.days * 86400 + elapsed.seconds
    seconds += offset if stamp[21:22] == b'-' else -offset
    if seconds < 0:
        raise UnsupportedLogTimestamp
    try:
        local = datetime.fromtimestamp(seconds, PARIS)
    except (ValueError, OverflowError, OSError) as error:
        raise UnsupportedLogTimestamp from error
    return local.strftime('%Y%m%d:%H:%M:%S').encode('ascii')


def paris_line(line):
    stamp = APACHE_TIMESTAMP.match(line)
    if stamp is None or len(line) > MAX_NORMALIZED_LINE or not line.endswith(b'\n'):
        raise UnsupportedLogTimestamp
    local = paris_timestamp(stamp[1])
    return line[:stamp.start(1)] + local + line[stamp.end(1):], local[:8]

def count(value):
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0 or int(value) != value or value > 2**53 - 1:
        raise ValueError('Invalid GoAccess metric')
    return int(value)


def qualified_label(label, panel):
    if panel == 'visitors':
        if not re.fullmatch(r'\d{8}', label):
            raise ValueError('Unsupported GoAccess date grain')
        label = datetime.strptime(label, '%Y%m%d').date().isoformat()
    elif panel in ('requests', 'static_requests', 'not_found'):
        label = label.split('?', 1)[0].split('#', 1)[0][:500]
        if not label.startswith('/') or label.startswith('//'):
            label = '(requête hors chemin local)'
    elif panel == 'referring_sites':
        # Keep only a domain. No referring URL, query, IP address or credential.
        if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z]{2,63}', label) or re.search(r'\d+\.\d+\.\d+\.\d+', label):
            label = '(référent non retenu)'
    else:
        label = re.sub(r'[\x00-\x1f\x7f]', '', label)[:160]
    return label


def qualified_row(row, panel):
    label = qualified_label(str(row['data']), panel)
    hits = count(row['hits']['count'])
    profiles = count(row['visitors']['count'])
    if profiles > hits:
        raise ValueError('Inconsistent GoAccess profiles')
    return {'label': label, 'hits': hits, 'profiles': profiles, 'bytes': count(row['bytes']['count'])}


def rows(raw, panel):
    data = raw.get(panel, {}).get('data', [])
    if not isinstance(data, list) or len(data) > MAX_REPORT_ROWS:
        raise ValueError('Invalid GoAccess panel')
    return [qualified_row(row, panel) for row in data]


def qualify(raw):
    if not isinstance(raw.get('general'), dict):
        raise ValueError('Missing GoAccess summary')
    panels = {panel: rows(raw, panel) for panel in PANELS}
    if not panels['visitors']:
        raise ValueError('No daily observations from GoAccess')
    panels['visitors'].sort(key=lambda row: row['label'])
    panels['visit_time'].sort(key=lambda row: row['label'])
    if len({r['label'] for r in panels['visitors']}) != len(panels['visitors']):
        raise ValueError('Duplicate daily observations')
    requests = sum(r['hits'] for r in panels['visitors'])
    profiles = sum(r['profiles'] for r in panels['visitors'])
    if requests != count(raw['general']['valid_requests']) or profiles != count(raw['general']['unique_visitors']):
        raise ValueError('Daily metrics disagree with GoAccess summary')
    return {'requests': requests, 'dailyProfiles': profiles, 'bytes': sum(r['bytes'] for r in panels['visitors']), 'panels': panels}


def run_aggregate(spool, output, without_bots, *, paris_dates=False, deadline=None, daily=False, native=False):
    date_format = '%Y%m%d:%H:%M:%S' if paris_dates else '%d/%b/%Y:%H:%M:%S %z'
    command = [
        GOACCESS, '-', '--no-global-config',
        '--log-format=%h %^[%x] "%r" %s %b "%R" "%u"',
        f'--datetime-format={date_format}', '--no-query-string',
        '--anonymize-ip', f'--max-items={MAX_DAY_ROWS if daily else MAX_REPORT_ROWS}',
        '--chunk-size=256', f'--output={output}',
    ]
    # With --tz, GoAccess 1.12 calls tzset() for each input timestamp.
    # These date and hour labels are already Paris civil time. A fixed engine
    # timezone avoids a second conversion at the daylight saving transition.
    env = None
    if paris_dates:
        env = os.environ | {'TZ': 'UTC0'}
    else:
        command.append(f'--tz={PARIS.key}')
    for panel in UNUSED_PANELS:
        command.append(f'--ignore-panel={panel}')
    if native:
        command.extend((
            '--external-assets', '--jobs=4', '--html-report-title=polradar.fr',
            '--html-prefs={"theme":"darkPurple","layout":"horizontal","showTables":true}',
        ))
    if without_bots:
        command.append('--ignore-crawlers')
    if daily:
        command.append('--num-tests=0')
    remaining = COLLECTION_TIMEOUT_SECONDS if deadline is None else deadline - time.monotonic()
    if remaining <= 0:
        raise subprocess.TimeoutExpired(GOACCESS, COLLECTION_TIMEOUT_SECONDS)
    spool.seek(0)
    process = subprocess.run(
        command, stdin=spool, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        timeout=remaining, env=env, check=False,
    )
    if process.returncode or not output.is_file():
        raise ValueError('GoAccess generation failed; previous report retained')
    if output.stat().st_size > (96 if daily else 20) * 1024 * 1024:
        if daily:
            raise UnsupportedDailyBatch('Daily GoAccess output exceeds its bound')
        raise ValueError('GoAccess generation failed; previous report retained')


def read_aggregate(output, without_bots):
    with output.open(encoding='utf-8') as stream:
        raw = json.load(stream)
    # A log containing only known crawlers legitimately has no filtered daily rows.
    if without_bots and not raw.get('visitors', {}).get('data'):
        if not isinstance(raw.get('general'), dict):
            raise ValueError('Invalid filtered summary')
        if count(raw['general']['valid_requests']) or count(raw['general']['unique_visitors']):
            raise ValueError('Missing filtered observations')
        return {'requests': 0, 'dailyProfiles': 0, 'bytes': 0, 'panels': {panel: [] for panel in PANELS}}
    return qualify(raw)


def access_logs(log_dir):
    files = {}
    slots = set()
    for path in sorted(log_dir.iterdir()):
        if not re.fullmatch(r'access\.log(?:\.\d+(?:\.gz)?)?', path.name):
            continue
        meta = path.lstat()
        identity = (meta.st_dev, meta.st_ino)
        slot = path.name.removesuffix('.gz')
        if not stat.S_ISREG(meta.st_mode) or identity in files.values() or slot in slots:
            raise ValueError('Unexpected access-log set')
        files[path] = identity
        slots.add(slot)
    if len(files) > 30:
        raise ValueError('Unexpected access-log set')
    return files


@contextmanager
def open_log(path, expected):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as raw:
        opened = os.fstat(raw.fileno())
        if not stat.S_ISREG(opened.st_mode) or (opened.st_dev, opened.st_ino) != expected:
            raise ValueError('Access logs rotated during collection')
        incoming = gzip.GzipFile(fileobj=raw) if path.suffix == '.gz' else raw
        with incoming:
            yield incoming, opened


def spool_logs(log_dir, files, spool, *, deadline=None):
    size = 0
    for path, identity in files.items():
        with open_log(path, identity) as (incoming, _):
            while chunk := incoming.read(1024 * 1024):
                if deadline is not None and time.monotonic() >= deadline:
                    raise subprocess.TimeoutExpired(GOACCESS, COLLECTION_TIMEOUT_SECONDS)
                size += len(chunk)
                if size > MAX_BYTES:
                    raise AccessLogLimitExceeded('Access logs exceed the reviewed generation limit')
                spool.write(chunk)
    if access_logs(log_dir) != files:
        raise ValueError('Access logs rotated during collection')
    return size


def daily_observations(all_traffic, filtered, end):
    if all_traffic is None:
        return []
    all_days = {row['label']: row for row in all_traffic['panels']['visitors']}
    filtered_days = {row['label']: row for row in filtered['panels']['visitors']}
    if any(day > end for day in all_days) or filtered_days.keys() - all_days.keys():
        raise ValueError('Inconsistent coverage of daily observations')
    observed = []
    for day, row in all_days.items():
        visible = {key: count(row[key]) for key in ('hits', 'profiles', 'bytes')}
        filtered_row = filtered_days.get(day)
        reduced = {key: count(filtered_row[key]) if filtered_row else 0 for key in visible}
        if any(reduced[key] > visible[key] for key in reduced):
            raise ValueError('Inconsistent crawler-filtered day')
        totals = {'date': day, 'all': visible, 'withoutKnownBots': reduced}
        observed.append((day, visible['hits'], json.dumps(totals)))
    return observed


def history_directory(report):
    directory = report.parent / 'history'
    directory.mkdir(mode=0o700, exist_ok=True)
    meta = directory.lstat()
    if not stat.S_ISDIR(meta.st_mode) or meta.st_uid != os.geteuid() or meta.st_mode & 0o077:
        raise ValueError('Unsafe audience history directory')
    return directory


def private_database(directory, name):
    database = directory / name
    try:
        meta = database.lstat()
    except FileNotFoundError:
        pass
    else:
        if not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.geteuid() or meta.st_mode & 0o027:
            raise ValueError('Unsafe audience database')
    return sqlite3.connect(database)


def preserve_history(report, today, observed):
    directory = history_directory(report)
    start = (today - timedelta(days=HISTORY_DAYS - 1)).isoformat()
    end = today.isoformat()
    # One row per day. Keep the larger observation when the oldest
    # days of the log window become partial or disappear during rotation.
    upsert = (' ON CONFLICT(day) DO UPDATE SET hits=excluded.hits, payload=excluded.payload'
              ' WHERE excluded.hits > hits')
    with closing(private_database(directory, 'daily.sqlite3')) as store, store:
        store.execute('BEGIN IMMEDIATE')
        store.execute('CREATE TABLE IF NOT EXISTS recent'
                      ' (day TEXT PRIMARY KEY, hits INTEGER NOT NULL, payload TEXT NOT NULL)')
        store.execute('CREATE TABLE IF NOT EXISTS archived'
                      ' (day TEXT PRIMARY KEY, hits INTEGER NOT NULL, payload TEXT NOT NULL)')
        store.executemany('INSERT INTO recent VALUES (?, ?, ?)' + upsert, observed)
        store.execute('INSERT INTO archived SELECT * FROM recent WHERE day < ?' + upsert, (start,))
        store.execute('DELETE FROM recent WHERE day < ?', (start,))
        # Also accommodate a corrected server date without marking an archived
        # observation missing inside the active window.
        store.execute('INSERT INTO recent SELECT * FROM archived WHERE day >= ?' + upsert, (start,))
        store.execute('DELETE FROM archived WHERE day >= ?', (start,))
        recent_rows = store.execute('SELECT payload FROM recent WHERE day <= ? ORDER BY day', (end,))
        days = [json.loads(payload) for (payload,) in recent_rows]
        archived_rows = store.execute('SELECT payload FROM archived ORDER BY day')
        archived = [json.loads(payload) for (payload,) in archived_rows]
    return {'startDate': start, 'endDate': end, 'days': days, 'archived': archived}


def log_signature(info):
    return f'{info.st_dev}:{info.st_ino}:{info.st_size}:{info.st_mtime_ns}:{info.st_ctime_ns}'


def snapshot_lines(path, info, deadline):
    compressed = path.suffix == '.gz'
    remaining = info.st_size
    with open_log(path, (info.st_dev, info.st_ino)) as (incoming, opened):
        if compressed and log_signature(opened) != log_signature(info):
            raise ValueError('Compressed access log changed during collection')
        while compressed or remaining > 0:
            if time.monotonic() >= deadline:
                raise subprocess.TimeoutExpired(GOACCESS, COLLECTION_TIMEOUT_SECONDS)
            limit = MAX_NORMALIZED_LINE + 1 if compressed else min(MAX_NORMALIZED_LINE + 1, remaining)
            line = incoming.readline(limit)
            if not line:
                if not compressed:
                    raise ValueError('Access log truncated during collection')
                break
            remaining -= len(line)
            yield line
        if compressed and log_signature(path.lstat()) != log_signature(info):
            raise ValueError('Compressed access log changed during collection')


def index_log(path, info, available, deadline):
    size = 0
    dates = {}
    for line in snapshot_lines(path, info, deadline):
        size += len(line)
        if size > available:
            raise AccessLogLimitExceeded('Access logs exceed the reviewed generation limit')
        normalized, day = paris_line(line)
        if day not in dates:
            if len(dates) >= MAX_BATCH_DAYS:
                raise UnsupportedDailyBatch('Too many dates in the log window')
            dates[day] = sha256()
        dates[day].update(normalized)
    return size, {day.decode('ascii'): digest.hexdigest() for day, digest in dates.items()}


def plan_batches(store, log_dir, files, deadline):
    size = 0
    batches = {}
    signatures = []
    for path, expected in files.items():
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or (info.st_dev, info.st_ino) != expected:
            raise ValueError('Access logs rotated during collection')
        signature = log_signature(info)
        signatures.append(signature)
        cached = store.execute('SELECT bytes, days FROM source_log WHERE signature = ?', (signature,)).fetchone()
        if cached is None:
            length, dates = index_log(path, info, MAX_BYTES - size, deadline)
            with store:
                store.execute('INSERT OR REPLACE INTO source_log VALUES (?, ?, ?)',
                              (signature, length, json.dumps(dates)))
        else:
            length, indexed = cached
            dates = json.loads(indexed)
        size += length
        if size > MAX_BYTES:
            raise AccessLogLimitExceeded('Access logs exceed the reviewed generation limit')
        for day, digest in dates.items():
            batches.setdefault(day, []).append((path, info, digest))
        if len(batches) > MAX_BATCH_DAYS:
            raise UnsupportedDailyBatch('Too many dates in the log window')
    if access_logs(log_dir) != files:
        raise ValueError('Access logs rotated during collection')
    if not batches:
        return []
    engine = sha256(Path(GOACCESS).read_bytes()).digest()
    with store:
        placeholders = ','.join('?' for _ in signatures)
        store.execute(f'DELETE FROM source_log WHERE signature NOT IN ({placeholders})', signatures)
    return [(day, sources, sha256(engine + b''.join(bytes.fromhex(digest) for _, _, digest in sources)).digest())
            for day, sources in batches.items()]


def spool_day(day, sources, spool, deadline):
    day_key = day.encode('ascii')
    for path, info, expected in sources:
        digest = sha256()
        for line in snapshot_lines(path, info, deadline):
            normalized, current = paris_line(line)
            if current == day_key:
                spool.write(normalized)
                digest.update(normalized)
        if digest.hexdigest() != expected:
            raise ValueError('Access log changed after indexing')


def batch_records(path, day, scope):
    with path.open(encoding='utf-8') as stream:
        raw = json.load(stream)
    general = raw['general']
    visitors = rows(raw, 'visitors')
    if (len(visitors) > 1 or any(row['label'].replace('-', '') != day for row in visitors)
            or sum(row['hits'] for row in visitors) != count(general['valid_requests'])
            or sum(row['profiles'] for row in visitors) != count(general['unique_visitors'])):
        raise ValueError('Daily metrics disagree with GoAccess summary')
    for panel in PANELS:
        section = raw.get(panel, {})
        data = section.get('data', [])
        if not isinstance(data, list) or len(data) >= MAX_DAY_ROWS:
            raise UnsupportedDailyBatch('Daily GoAccess panel is truncated')
        # GoAccess reports the raw item count even when the JSON has only top
        # items. For hierarchical panels that count includes child keys.
        if panel not in ('browsers', 'status_codes') and section:
            if len(data) != count(section['metadata']['data']['total']['value']):
                raise UnsupportedDailyBatch('Daily GoAccess panel is incomplete')
        # Keep the existing key for unambiguous rows so older days stay reusable.
        identities = []
        for item in data:
            key = json.dumps([item['data'], item.get('method'), item.get('protocol')], separators=(',', ':'))
            identities.append(sha256(key.encode('utf-8')).digest())
        occurrences = Counter(identities)
        for index, (item, identity) in enumerate(zip(data, identities, strict=True)):
            row = qualified_row(item, panel)
            if occurrences[identity] > 1:
                # The export cannot distinguish these rows across days. Keep each
                # native row separate, including the first, without adding profiles.
                identity += day.encode('ascii') + index.to_bytes(4, 'big')
            yield day, scope, panel, identity, row['label'], row['hits'], row['profiles'], row['bytes']


def cached_view(store, scope):
    panels = {}
    for panel in PANELS:
        order = 'label, identity' if panel in ('visitors', 'visit_time') else 'total_hits DESC, label, identity'
        results = store.execute(
            'SELECT label, SUM(hits) AS total_hits, SUM(profiles), SUM(bytes)'
            ' FROM metric JOIN snapshot USING (day) WHERE scope = ? AND panel = ?'
            f' GROUP BY identity, label ORDER BY {order} LIMIT ?', (scope, panel, MAX_REPORT_ROWS),
        )
        panels[panel] = [dict(label=label, hits=count(hits), profiles=count(profiles), bytes=count(size))
                         for label, hits, profiles, size in results]
    return {'requests': count(sum(row['hits'] for row in panels['visitors'])),
            'dailyProfiles': count(sum(row['profiles'] for row in panels['visitors'])),
            'bytes': count(sum(row['bytes'] for row in panels['visitors'])), 'panels': panels}


def cached_reports(log_dir, files, state, directory, deadline):
    with closing(private_database(state, 'goaccess-rollup-v1.sqlite3')) as store:
        store.execute('PRAGMA foreign_keys=ON')
        store.execute('CREATE TABLE IF NOT EXISTS source_log ('
                      'signature TEXT PRIMARY KEY, bytes INTEGER NOT NULL, days TEXT NOT NULL)')
        store.execute('CREATE TABLE IF NOT EXISTS batch (day TEXT PRIMARY KEY, digest BLOB NOT NULL)')
        store.execute('CREATE TABLE IF NOT EXISTS metric ('
                      'day TEXT NOT NULL REFERENCES batch(day) ON DELETE CASCADE, scope INTEGER NOT NULL,'
                      ' panel TEXT NOT NULL, identity BLOB NOT NULL, label TEXT NOT NULL,'
                      ' hits INTEGER NOT NULL, profiles INTEGER NOT NULL, bytes INTEGER NOT NULL,'
                      ' PRIMARY KEY (day, scope, panel, identity)) WITHOUT ROWID')
        batches = plan_batches(store, log_dir, files, deadline)
        if not batches:
            return None, None
        store.execute('CREATE TEMP TABLE snapshot (day TEXT PRIMARY KEY, digest BLOB NOT NULL)')
        with store:
            store.executemany('INSERT INTO snapshot VALUES (?, ?)', ((day, digest) for day, _, digest in batches))
            store.execute('DELETE FROM batch WHERE day NOT IN (SELECT day FROM snapshot)')
        stored = dict(store.execute('SELECT day, digest FROM batch'))
        # Complete older, stable days first so a growing live day cannot keep
        # invalidating the only batch that fits on subsequent runs.
        pending = sorted(((day, spool, digest) for day, spool, digest in batches if stored.get(day) != digest),
                         key=lambda item: item[0])
        all_report = directory / 'all.json'
        filtered_report = directory / 'filtered.json'
        for index, (day, sources, digest) in enumerate(pending):
            try:
                # Only one day's expanded input exists at a time, outside the
                # runtime directory (which may be tmpfs).
                with tempfile.TemporaryFile(dir=state) as spool:
                    spool_day(day, sources, spool, deadline)
                    run_aggregate(spool, all_report, False, paris_dates=True, deadline=deadline, daily=True)
                    run_aggregate(spool, filtered_report, True, paris_dates=True, deadline=deadline, daily=True)
            except subprocess.TimeoutExpired as error:
                if index:
                    raise CacheWarmup(len(batches) - len(pending) + index, len(batches)) from error
                raise
            with store:
                store.execute('DELETE FROM batch WHERE day = ?', (day,))
                store.execute('INSERT INTO batch VALUES (?, ?)', (day, digest))
                for scope, path in enumerate((all_report, filtered_report)):
                    store.executemany('INSERT INTO metric VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                                      batch_records(path, day, scope))
                    path.unlink()
        if access_logs(log_dir) != files:
            raise ValueError('Access logs rotated during collection')
        with store:
            store.execute('BEGIN IMMEDIATE')
            (ready,) = store.execute('SELECT COUNT(*) FROM batch JOIN snapshot USING (day, digest)').fetchone()
            if ready != len(batches):
                raise ValueError('GoAccess cache changed during generation')
            all_traffic = cached_view(store, 0)
            filtered = cached_view(store, 1)
            if not all_traffic['panels']['visitors']:
                raise ValueError('No daily observations from GoAccess')
    print(f'GoAccess: {len(batches)} days, {len(pending)} parsed, {len(batches) - len(pending)} reused',
          file=sys.stderr, flush=True)
    return all_traffic, filtered


def full_reports(log_dir, files, state, directory, deadline):
    all_report = directory / 'all.json'
    filtered_report = directory / 'filtered.json'
    with tempfile.TemporaryFile(dir=state) as spool:
        if not spool_logs(log_dir, files, spool):
            return None, None
        run_aggregate(spool, all_report, False, deadline=deadline)
        run_aggregate(spool, filtered_report, True, deadline=deadline)
    return read_aggregate(all_report, False), read_aggregate(filtered_report, True)


def record_warmup(state, progress):
    with tempfile.TemporaryDirectory(dir=state, prefix='.warmup-') as name:
        marker = Path(name) / 'warmup.json'
        marker.write_text(json.dumps({'completedDays': progress.complete, 'totalDays': progress.expected}))
        os.replace(marker, state / marker.name)
    print(f'GoAccess: cache warming up ({progress.complete}/{progress.expected} days); previous report retained',
          file=sys.stderr, flush=True)


def generate(log_dir=LOG_DIR, report=REPORT, runtime=RUNTIME, *, now=None):
    os.umask(0o027)
    deadline = time.monotonic() + COLLECTION_TIMEOUT_SECONDS
    now = datetime.now(timezone.utc) if now is None else now
    today = now.astimezone(PARIS).date()
    files = access_logs(log_dir)
    payload = {'schemaVersion': 1, 'generatedAt': now.isoformat(), 'engine': 'GoAccess', 'status': 'waiting', 'logFiles': len(files), 'all': None, 'withoutKnownBots': None}
    state = history_directory(report)
    with tempfile.TemporaryDirectory(dir=runtime, prefix='build-') as temporary:
        directory = Path(temporary)
        if files:
            try:
                payload['all'], payload['withoutKnownBots'] = cached_reports(log_dir, files, state, directory, deadline)
            except (UnsupportedLogTimestamp, UnsupportedDailyBatch) as error:
                print(f'GoAccess: {type(error).__name__}; parsing the original snapshot', file=sys.stderr, flush=True)
                # The original bytes and parser retain their previous semantics.
                for output in (directory / 'all.json', directory / 'filtered.json'):
                    output.unlink(missing_ok=True)
                payload['all'], payload['withoutKnownBots'] = full_reports(log_dir, files, state, directory, deadline)
            except CacheWarmup as progress:
                record_warmup(state, progress)
                return None
        if payload['all'] is not None:
            if payload['withoutKnownBots']['requests'] > payload['all']['requests']:
                raise ValueError('Inconsistent crawler-filtered total')
            payload['status'] = 'ready'
            payload['firstDate'] = payload['all']['panels']['visitors'][0]['label']
            payload['lastDate'] = payload['all']['panels']['visitors'][-1]['label']
        observed = daily_observations(payload['all'], payload['withoutKnownBots'], today.isoformat())
        payload['history'] = preserve_history(report, today, observed)
        # Stage each run on the report's filesystem. A file left by an
        # interrupted generation must not block later publications.
        with tempfile.TemporaryDirectory(dir=report.parent, prefix='.publish-') as staging:
            temporary_report = Path(staging) / report.name
            with temporary_report.open('x', encoding='utf-8') as output:
                json.dump(payload, output, ensure_ascii=False, allow_nan=False, separators=(',', ':'))
                output.write('\n')
                output.flush()
                os.fsync(output.fileno())
            if temporary_report.stat().st_size > 20 * 1024 * 1024:
                raise ValueError('Generated report exceeds its bound')
            (state / 'warmup.json').unlink(missing_ok=True)
            os.replace(temporary_report, report)
    return payload


if __name__ == '__main__':
    deadline = time.monotonic() + COLLECTION_TIMEOUT_SECONDS
    try:
        generate()
    except Exception as error:
        # Parsing errors may contain raw requests. Never emit their messages.
        raise SystemExit(f'GoAccess: {type(error).__name__}; previous report retained') from None

    # A slow native export must never discard or delay the next qualified report.
    try:
        publish_native = runpy.run_path(str(Path(__file__).with_name('native.py')))['publish_native']
        publish_native(REPORT, LOG_DIR, access_logs, spool_logs, run_aggregate, PANELS, qualified_label, deadline)
    except Exception as error:
        print(f'GoAccess HTML: {type(error).__name__}; previous native report retained',
              file=sys.stderr, flush=True)
