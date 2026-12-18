#!/usr/bin/env python3
"""Rebuild private GoAccess reports and preserve qualified daily totals."""
from contextlib import closing
from datetime import datetime, timedelta, timezone
from functools import lru_cache
import gzip
import json
import math
import os
from pathlib import Path
import re
import sqlite3
import stat
import subprocess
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
    return line[:stamp.start(1)] + paris_timestamp(stamp[1]) + line[stamp.end(1):]


def count(value):
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0 or int(value) != value or value > 2**53 - 1:
        raise ValueError('Invalid GoAccess metric')
    return int(value)


def rows(raw, panel):
    data = raw.get(panel, {}).get('data', [])
    if not isinstance(data, list) or len(data) > 10000:
        raise ValueError('Invalid GoAccess panel')
    result = []
    for row in data:
        label = str(row['data'])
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
        result.append({'label': label, 'hits': count(row['hits']['count']), 'profiles': count(row['visitors']['count']), 'bytes': count(row['bytes']['count'])})
        if result[-1]['profiles'] > result[-1]['hits']:
            raise ValueError('Inconsistent GoAccess profiles')
    return result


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


def run_aggregate(spool, output, without_bots, *, paris_dates=False, deadline=None):
    date_format = '%Y%m%d:%H:%M:%S' if paris_dates else '%d/%b/%Y:%H:%M:%S %z'
    command = [
        GOACCESS, '-', '--no-global-config',
        '--log-format=%h %^[%x] "%r" %s %b "%R" "%u"',
        f'--datetime-format={date_format}', '--no-query-string',
        '--anonymize-ip', '--max-items=10000', '--chunk-size=256', f'--output={output}',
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
    if without_bots:
        command.append('--ignore-crawlers')
    remaining = COLLECTION_TIMEOUT_SECONDS if deadline is None else deadline - time.monotonic()
    if remaining <= 0:
        raise subprocess.TimeoutExpired(GOACCESS, COLLECTION_TIMEOUT_SECONDS)
    spool.seek(0)
    process = subprocess.run(
        command, stdin=spool, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        timeout=remaining, env=env, check=False,
    )
    if process.returncode or not output.is_file() or output.stat().st_size > 20 * 1024 * 1024:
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


def spool_logs(log_dir, files, spool, *, paris_dates=False):
    size = 0
    spool.seek(0)
    spool.truncate()
    for path, expected in files.items():
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(fd, 'rb') as raw:
            opened = os.fstat(raw.fileno())
            if not stat.S_ISREG(opened.st_mode) or (opened.st_dev, opened.st_ino) != expected:
                raise ValueError('Access logs rotated during collection')
            incoming = gzip.GzipFile(fileobj=raw) if path.suffix == '.gz' else raw
            with incoming:
                while chunk := (
                    incoming.readline(MAX_NORMALIZED_LINE + 1)
                    if paris_dates else incoming.read(1024 * 1024)
                ):
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise AccessLogLimitExceeded('Access logs exceed the reviewed generation limit')
                    spool.write(paris_line(chunk) if paris_dates else chunk)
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


def preserve_history(report, today, observed):
    directory = history_directory(report)
    database = directory / 'daily.sqlite3'
    if database.exists() or database.is_symlink():
        meta = database.lstat()
        if not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.geteuid() or meta.st_mode & 0o027:
            raise ValueError('Unsafe audience history file')
    start = (today - timedelta(days=HISTORY_DAYS - 1)).isoformat()
    end = today.isoformat()
    # One row per day. Keep the larger observation when the oldest
    # days of the log window become partial or disappear during rotation.
    upsert = (' ON CONFLICT(day) DO UPDATE SET hits=excluded.hits, payload=excluded.payload'
              ' WHERE excluded.hits > hits')
    with closing(sqlite3.connect(database)) as store, store:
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


def generate(log_dir=LOG_DIR, report=REPORT, runtime=RUNTIME, *, now=None):
    os.umask(0o027)
    deadline = time.monotonic() + COLLECTION_TIMEOUT_SECONDS
    now = datetime.now(timezone.utc) if now is None else now
    today = now.astimezone(PARIS).date()
    files = access_logs(log_dir)
    payload = {'schemaVersion': 1, 'generatedAt': now.isoformat(), 'engine': 'GoAccess', 'status': 'waiting', 'logFiles': len(files), 'all': None, 'withoutKnownBots': None}
    with tempfile.TemporaryDirectory(dir=runtime, prefix='build-') as temporary:
        directory = Path(temporary)
        all_report = directory / 'all.json'
        filtered_report = directory / 'filtered.json'
        # A spool on the private state filesystem avoids charging the whole
        # expanded log to tmpfs when the service runtime is in memory.
        with tempfile.TemporaryFile(dir=history_directory(report)) as spool:
            paris_dates = True
            try:
                size = spool_logs(log_dir, files, spool, paris_dates=True)
            except UnsupportedLogTimestamp:
                # Replay the exact original bytes for nonstandard timestamps
                # and incomplete lines.
                paris_dates = False
                size = spool_logs(log_dir, files, spool)
            if size:
                run_aggregate(
                    spool, all_report, False, paris_dates=paris_dates, deadline=deadline,
                )
                run_aggregate(
                    spool, filtered_report, True, paris_dates=paris_dates, deadline=deadline,
                )
        if size:
            # Release the spool and both engine processes before decoding JSON.
            payload['all'] = read_aggregate(all_report, False)
            payload['withoutKnownBots'] = read_aggregate(filtered_report, True)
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
            os.replace(temporary_report, report)
    return payload


if __name__ == '__main__':
    try:
        generate()
    except Exception as error:
        # Parsing errors may contain raw requests. Never emit their messages.
        raise SystemExit(f'GoAccess: {type(error).__name__}; previous report retained') from None
