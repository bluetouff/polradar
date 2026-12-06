#!/usr/bin/env python3
"""Check a bounded batch of catalogue links. Never modify editorial data."""

import argparse
from collections import Counter
from datetime import datetime, timedelta, timezone
import http.client
import importlib.util
import json
from pathlib import Path
import re
import ssl
import tempfile
from time import monotonic
from urllib.parse import urldefrag, urlsplit

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('watch', ROOT / 'scripts/watch-sources.py')
watch = importlib.util.module_from_spec(spec)
spec.loader.exec_module(watch)

STATUSES = frozenset({
    'accessible', 'deplace', 'pdf-devenu-html', 'restreint', 'limite',
    'indisponible', 'incertain',
})
ID = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
REPORT_LIMIT = 4 * 1024 * 1024
MAX_PER_HOST = 2
RUN_SECONDS = 90
CHECK_SECONDS = 8
PDF_DOWNLOAD = re.compile(r'/(?:notices/)?medias/fichiers/(?:open|add)/[1-9][0-9]{0,6}')
HTML_PREFIX = re.compile(rb'\s*(?:<!doctype\s+html\b|<html\b|<head\b|<body\b|<!--)', re.I)


def pdf_link(url):
    parts = urlsplit(url)
    return (
        parts.path.lower().endswith('.pdf')
        or re.match(r'^page=[1-9][0-9]*(?:&|$)', parts.fragment)
        or (parts.hostname in {'www.commission-des-sondages.fr', 'commission-des-sondages.fr'}
            and PDF_DOWNLOAD.fullmatch(parts.path))
    )


def previous_checks(path):
    if path.is_symlink():
        raise ValueError('Le journal des liens ne doit pas être un lien symbolique')
    if not path.exists():
        return {}
    if not path.is_file() or path.stat().st_size > REPORT_LIMIT:
        raise ValueError('Journal des liens hors limites')
    report = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(report, dict) or report.get('version') != 1 or not isinstance(report.get('checks'), dict):
        raise ValueError('Format du journal des liens inconnu')
    return report['checks']


def due_date(previous, version):
    if not isinstance(previous, dict) or previous.get('urlSha256') != version:
        return datetime.min.replace(tzinfo=timezone.utc)
    try:
        checked = datetime.fromisoformat(previous['checkedAt'])
        if checked.tzinfo is None or previous['status'] not in STATUSES:
            raise ValueError('Contrôle invalide')
        return checked + timedelta(days=7 if previous['status'] == 'accessible' else 1)
    except (KeyError, OverflowError, TypeError, ValueError):
        return datetime.min.replace(tzinfo=timezone.utc)


def inspect(source, allowed_hosts):
    url = urldefrag(source['url']).url
    result = {
        'urlSha256': watch.http_cache.key(source['url']),
        'checkedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
        'status': 'incertain',
        'httpStatus': None,
        'reason': 'reponse-inexploitable',
    }
    meta = {}
    try:
        status, content_type, prefix, destination = watch.fetch(
            url, allowed_hosts, with_url=True, timeout=CHECK_SECONDS,
            response_meta=meta, link_prefix=True,
        )
    except ssl.SSLError:
        result['reason'] = 'tls'
    except TimeoutError:
        result.update(status='indisponible', reason='delai')
    except OSError:
        result.update(status='indisponible', reason='connexion')
    except http.client.HTTPException:
        result['reason'] = 'protocole-http'
    except ValueError:
        result['reason'] = 'destination-format-ou-reponse-refuses'
    else:
        if meta.get('deferred'):
            return None  # The host is still in its persisted Retry-After window.
        result['httpStatus'] = status
        if status == 429:
            result.update(status='limite', reason='retry-after')
        elif status in (401, 403, 451):
            result.update(status='restreint', reason='http')
        elif status >= 400:
            result.update(status='indisponible', reason='http')
        elif status in (200, 206) and prefix:
            expects_pdf = pdf_link(source['url']) or pdf_link(destination) or content_type == 'application/pdf'
            if expects_pdf and not prefix.startswith(b'%PDF-'):
                if content_type in ('text/html', 'application/xhtml+xml') or HTML_PREFIX.match(prefix.removeprefix(b'\xef\xbb\xbf')):
                    result.update(status='pdf-devenu-html', reason='signature-pdf-absente')
                else:
                    result['reason'] = 'signature-pdf-absente'
            else:
                moved = urldefrag(destination).url != url
                result.update(status='deplace' if moved else 'accessible', reason='redirection' if moved else 'http')
    return result


def citation_counts(measures):
    counts = Counter()
    for measure in measures:
        if measure.get('scope') != 'archive':
            counts.update({ref['sourceId'] for ref in measure.get('sourceRefs', [])})
    return counts


def run(sources, previous, *, limit, now, selected=(), clock=monotonic, citations=None):
    citations = citations or {}
    hosts = {urlsplit(source['url']).hostname for source in sources}
    checks = {
        source['id']: previous[source['id']]
        for source in sources
        if isinstance(previous.get(source['id']), dict)
        and previous[source['id']].get('urlSha256') == watch.http_cache.key(source['url'])
    }
    recent = (now - timedelta(days=30)).date().isoformat()

    def priority(source):
        return (
            source.get('kind') not in ('institution', 'campagne', 'parti'),
            (source.get('published') or '') < recent,
            -citations.get(source['id'], 0),
            source['id'],
        )

    new, revisits = [], []
    for source in sources:
        identifier = source['id']
        if selected and identifier not in selected:
            continue
        prior = checks.get(identifier)
        due = due_date(prior, watch.http_cache.key(source['url']))
        if due > now:
            continue
        if prior is None:
            new.append(source)
        else:
            revisits.append((due, source))
    new.sort(key=priority)
    revisits.sort(key=lambda pair: (pair[0], priority(pair[1])))
    pending = iter(new)
    repeat = iter(source for _, source in revisits)
    host_counts = Counter()
    completed = Counter()
    deadline = clock() + RUN_SECONDS

    def next_origin(queue):
        for source in queue:
            host = urlsplit(source['url']).hostname
            if host is not None and host_counts[host.removeprefix('www.')] < MAX_PER_HOST:
                return source, host.removeprefix('www.')
        return None

    for index in range(limit):
        if clock() + CHECK_SECONDS > deadline:
            break
        # Reserve alternate slots for first checks so frequent producers
        # cannot crowd the rest of the catalogue out of the rotation.
        first, second = (pending, repeat) if index % 2 == 0 else (repeat, pending)
        chosen = next_origin(first) or next_origin(second)
        if chosen is None:
            break
        source, family = chosen
        host_counts[family] += 1
        check = inspect(source, hosts & {family, 'www.' + family})
        if check is None:
            completed['differe'] += 1
            continue
        failures = checks.get(source['id'], {}).get('echecsConsecutifs', 0)
        if check['status'] in {'indisponible', 'restreint', 'incertain'}:
            check['echecsConsecutifs'] = min(9, failures + 1) if type(failures) is int and failures >= 0 else 1
        checks[source['id']] = check
        completed[check['status']] += 1
    return checks, dict(completed)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, default=ROOT / 'artifacts/source-links.json')
    parser.add_argument('--limit', type=int, default=12, choices=range(1, 31), metavar='1–30')
    parser.add_argument('--source', action='append', default=[], metavar='ID')
    args = parser.parse_args()
    output = args.output
    previous = previous_checks(output)
    sources = json.loads((ROOT / 'src/data/sources.json').read_text(encoding='utf-8'))
    if any(not ID.fullmatch(source['id']) for source in sources):
        raise ValueError('Identifiant de source invalide')
    selected = set(args.source)
    if len(args.source) > 30 or not selected.issubset({source['id'] for source in sources}):
        parser.error('Choisir jusqu’à 30 identifiants du registre des sources')
    watch.configure_cache(output.with_suffix('.http.json'))
    measures = json.loads((ROOT / 'src/data/measures.json').read_text(encoding='utf-8'))
    checks, completed = run(sources, previous, limit=args.limit, now=datetime.now(timezone.utc),
                            selected=selected, citations=citation_counts(measures))
    watch.STATE.save()
    data = json.dumps({'version': 1, 'checks': checks}, ensure_ascii=False, indent=2) + '\n'
    if len(data.encode()) > REPORT_LIMIT:
        raise ValueError('Journal des liens hors limites')
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False, mode='w', encoding='utf-8') as temporary:
        temp_path = Path(temporary.name)
        try:
            temporary.write(data)
            temporary.close()
            temp_path.replace(output)
        finally:
            temp_path.unlink(missing_ok=True)
    total = sum(not selected or source['id'] in selected for source in sources)
    covered = sum(not selected or source_id in selected for source_id in checks)
    print(json.dumps({'controles': completed, 'sourcesDansLeJournal': covered,
                      'sourcesDansLePerimetre': total}, ensure_ascii=False))


if __name__ == '__main__':
    main()
