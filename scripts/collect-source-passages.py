"""Freeze short, located excerpts for release builds. The HTTP cache stays local."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import threading
import time
from urllib.parse import urldefrag, urlsplit
from urllib.robotparser import RobotFileParser

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('passage_transport', ROOT / 'scripts/watch-sources.py')
transport = importlib.util.module_from_spec(spec)
spec.loader.exec_module(transport)
AGENT = 'Polradar-Source-Watch/1.0'
LOCK = threading.Lock()


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def write_file(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as out:
        tmp = Path(out.name)
        try:
            out.write(data)
            out.flush()
            os.replace(tmp, path)
        finally:
            tmp.unlink(missing_ok=True)


def write_json(path, value):
    write_file(path, (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode())


def documents(data):
    registry = {s['id']: s for s in json.loads((data / 'sources.json').read_bytes())}
    result = {}
    for measure in json.loads((data / 'measures.json').read_bytes()):
        for ref in measure['sourceRefs']:
            key = ref['sourceId']
            source = registry[key]
            if key not in result:
                result[key] = {'source': source, 'links': []}
            result[key]['links'].append({
                'id': measure['id'], 'version': measure['revision'], 'title': measure['title'], 'locator': ref['locator'],
                'fragment': ref.get('fragment') or '', 'description': measure.get('description') or '',
            })
    return result


def cache_paths(cache, url):
    root = cache / digest(url.encode())
    return root.with_suffix('.json'), root.with_suffix('.body')


def input_digest(doc):
    # A new fiche version, edited locator or replacement document needs a
    # fresh match even when the publisher kept the same address.
    raw = json.dumps(doc, sort_keys=True, ensure_ascii=False, separators=(',', ':'))
    return digest(raw.encode())


def pending_documents(docs, state, today, limit):
    changed, retry = [], []
    for key, doc in docs.items():
        old = state.get(key, {})
        if old.get('entree') != input_digest(doc):
            changed.append(key)
        elif old.get('revoirLe') and old['revoirLe'] <= today:
            retry.append(key)
    return (sorted(changed) + sorted(retry,key=lambda key:(state[key]['revoirLe'],key)))[:limit]


def update_coverage(state, docs, receipts, today):
    for row in receipts:
        key = row['id']
        original = row['etat'] in ('extrait-verifie','transcription-editoriale-conservee')
        entry = {'entree':input_digest(docs[key]), 'couverture':'extraits' if original else 'repere'}
        if not original:
            # Spread publisher retries over several editions, behind new sources.
            days = 30 if row['etat'] in ('robots-excluded','support-sans-transcription-verifiee','aucune-correspondance-litterale') else 7
            entry['revoirLe'] = (today + timedelta(days=days+int(entry['entree'][:2],16)%7)).isoformat()
        state[key] = entry


def stored(cache, url, *, successful_only=False):
    meta, body = cache_paths(cache, url)
    if not meta.is_file() or meta.is_symlink() or meta.stat().st_size > 8192:
        return None
    try:
        info = json.loads(meta.read_bytes())
        if info['url'] != url:
            return None
        if info['state'] != 'received':
            return None if successful_only else info
        if (body.is_symlink() or not body.is_file() or body.stat().st_size > transport.LARGE_PDF_LIMIT
                or digest(body.read_bytes()) != info['sha256']):
            return None
        return info
    except (ValueError, KeyError, OSError):
        return None


def publisher_rules(host):
    url = 'https://' + host + '/robots.txt'
    allowed = {host}
    # A publisher can redirect its canonical bare domain to its own www host.
    allowed.add(host[4:] if host.startswith('www.') else 'www.' + host)
    status, _, raw = transport.fetch(url, allowed, timeout=16)
    rules = RobotFileParser()
    if status in (404, 410):
        rules.allow_all = True
    elif status == 200 and len(raw) <= 512 * 1024:
        rules.parse(raw.decode('utf-8-sig', 'replace').splitlines())
    else:
        rules.disallow_all = True
    return rules, allowed


def collect(cache, urls, refresh=False):
    groups = defaultdict(list)
    for url in dict.fromkeys(urls):
        if not refresh and stored(cache, url) is not None:
            continue
        groups[urlsplit(url).hostname].append(url)
    cache.mkdir(parents=True, exist_ok=True, mode=0o700)

    def visit(item):
        host, queue = item
        count = 0
        try:
            rules, hosts = publisher_rules(host)
        except (OSError, ValueError):
            rules, hosts = None, {host}
        policies = {host:rules}
        def permitted(target):
            canonical = urlsplit(target).hostname
            if canonical not in policies:
                policies[canonical] = publisher_rules(canonical)[0]
            policy = policies[canonical]
            return policy is not None and policy.can_fetch(AGENT, target)
        interval = 1.0
        if rules:
            rate = rules.request_rate(AGENT)
            interval = max(interval, rules.crawl_delay(AGENT) or 0, rate.seconds / rate.requests if rate and rate.requests else 0)
        last_request = time.monotonic()
        consecutive_failures = 0
        for url in queue:
            meta, raw = cache_paths(cache, url)
            info = {'url': url, 'consulted': datetime.now(timezone.utc).isoformat(timespec='seconds')}
            if rules is None:
                info['state'] = 'robots-unavailable'
            elif not rules.can_fetch(AGENT, url):
                info['state'] = 'robots-excluded'
            elif interval > 30 or transport.STATE.deferred(host) or consecutive_failures >= 3:
                info['state'] = 'publisher-deferred'
            else:
                time.sleep(max(0, interval - (time.monotonic() - last_request)))
                last_request = time.monotonic()
                try:
                    code, mime, body, final_url = transport.fetch(
                        url, hosts, with_url=True, timeout=24, pdf_body_limit=transport.LARGE_PDF_LIMIT, permit=permitted,
                    )
                    info.update(http=code, mime=mime)
                    if code == 200 and (mime in ('text/html','application/xhtml+xml','text/plain','text/vtt') or body.startswith(b'%PDF-')):
                        if body and (mime != 'application/pdf' or body.startswith(b'%PDF-')):
                            info.update(state='received', sha256=digest(body), resolved=final_url)
                            write_file(raw, body)
                        else:
                            info['state'] = 'invalid-body'
                    else:
                        info['state'] = 'http-unavailable' if code != 200 else 'unsupported-content'
                    consecutive_failures = consecutive_failures + 1 if code >= 500 or code in (401,403) else 0
                except (OSError, ValueError, UnicodeError) as error:
                    info['state'] = 'fetch-error'
                    info['reason'] = type(error).__name__
                    if isinstance(error, ValueError):
                        # A single oversized file, unsupported redirect or excluded
                        # path says nothing about the next document on this host.
                        known = {'Document too large or invalid length', 'Document too large',
                                 'URL exclue par les règles de collecte', 'Untrusted URL',
                                 'Unexpected encoding', 'Incomplete document', 'Redirect limit'}
                        if str(error) in known:
                            info['reason'] = str(error)
                    else:
                        consecutive_failures += 1
            if refresh and info['state'] != 'received' and stored(cache, url, successful_only=True):
                # An unavailable host cannot invalidate the previous captured edition.
                write_json(meta.with_suffix('.attempt.json'), info)
            else:
                write_json(meta, info)
            count += 1
        with LOCK:
            print(f'{host} {count}', flush=True)

    # Each worker owns a publisher queue. No concurrent requests to one host.
    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(visit, sorted(groups.items(), key=lambda pair: -len(pair[1]))))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=('fetch','extract','update'))
    parser.add_argument('--data', type=Path, default=ROOT / 'src/data')
    parser.add_argument('--cache', type=Path, default=ROOT / '.cache/passage-documents')
    parser.add_argument('--ids', type=Path, help='JSON array of registered source identifiers')
    parser.add_argument('--output', type=Path, help='Directory for verified excerpts')
    parser.add_argument('--report', type=Path, help='Optional local extraction receipt')
    parser.add_argument('--refresh', action='store_true')
    parser.add_argument('--pending', type=int, help='Refresh at most this many new, changed or due sources')
    parser.add_argument('--coverage', type=Path, help='Update the public source coverage register')
    args = parser.parse_args()
    docs = documents(args.data)
    state_path = args.coverage or args.data / 'indexation-sources.json'
    state = json.loads(state_path.read_bytes()) if state_path.exists() else {}
    today = datetime.now(timezone.utc).date()
    if args.pending is not None:
        if args.action!='update' or args.ids or not 1<=args.pending<=200:
            parser.error('--pending requires update, 1–200 sources and no --ids')
        ids = pending_documents(docs,state,today.isoformat(),args.pending)
        docs = {key:docs[key] for key in ids}
        args.refresh = True
    if args.ids:
        ids = json.loads(args.ids.read_bytes())
        if not isinstance(ids, list) or not all(isinstance(k, str) and k in docs for k in ids):
            parser.error('Identifiant de source inconnu')
        docs = {key:docs[key] for key in dict.fromkeys(ids)}
    if args.action in ('fetch','update'):
        collect(args.cache, [urldefrag(d['source']['url']).url for d in docs.values()], args.refresh)
    if args.action in ('extract','update'):
        from source_passage_text import extract_documents
        receipts = extract_documents(docs, args.cache, args.output or args.data / 'passages-sources', args.report, stored, cache_paths, write_json)
        if args.coverage or args.pending is not None:
            update_coverage(state,docs,receipts,today)
            write_json(state_path,dict(sorted(state.items())))


if __name__ == '__main__':
    main()
