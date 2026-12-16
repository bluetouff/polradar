"""Publish searchable passages from the public edition, without following links."""
import hashlib
import json
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import quote, urlsplit


ROOT = Path(__file__).resolve().parents[1]
SHARD_BYTES = 512 * 1024
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())
SKIP = set('aside button form footer nav script style svg template noscript'.split())


class Element:
    def __init__(self, tag, attrs=()):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []

    def elements(self):
        return (child for child in self.children if isinstance(child, Element))

    def hidden(self):
        return (self.tag in SKIP or 'hidden' in self.attrs or
                self.attrs.get('aria-hidden') == 'true' or
                set(self.attrs.get('class', '').split()) &
                {'article-sources', 'editorial-note', 'brief-byline'})

    def text(self):
        if self.hidden():
            return ''
        if self.tag == 'br':
            return ' '
        value = ''.join(x.text() if isinstance(x, Element) else x for x in self.children)
        if self.tag in {'p', 'div', 'section', 'li', 'dt', 'dd', 'tr', 'td', 'th'}:
            return ' ' + value + ' '
        return value

    def walk(self, *, find_body=False):
        if not self.hidden() or (find_body and self.tag == 'aside' and 'hidden' not in self.attrs and self.attrs.get('aria-hidden') != 'true'):
            yield self
            for child in self.elements():
                yield from child.walk(find_body=find_body)


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = Element('document')
        self.stack = [self.root]
        self.feed(html)
        self.close()

    def handle_starttag(self, tag, attrs):
        node = Element(tag, attrs)
        self.stack[-1].children.append(node)
        if tag not in VOID:
            self.stack.append(node)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                return

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def clean(value):
    return ' '.join(value.split())


def public_url(href):
    if not isinstance(href, str) or len(href) > 1500 or re.search(r'[\x00-\x20\x7f\\]', href):
        return False
    try:
        parsed = urlsplit(href)
        host = (parsed.hostname or '').rstrip('.')
        return (parsed.scheme == 'https' and not parsed.username and not parsed.password and
                parsed.port in (None, 443) and '.' in host and not re.fullmatch(r'[\d.]+', host) and
                ':' not in host and not host.endswith(('.local', '.internal', '.localhost')))
    except ValueError:
        return False


def cited_links(nodes):
    refs = {}
    for node in nodes:
        for link in node.walk():
            if link.tag != 'a':
                continue
            href = link.attrs.get('href') or ''
            if public_url(href):
                label = clean(link.text())
                if label:
                    refs.setdefault(href, {'document': label, 'url': href})
    return list(refs.values())


def table_lines(table, notes):
    # Keep a complete table when a shared or vertically spanning heading would
    # become ambiguous in a single row. Never emit an isolated numeric cell.
    rows = [r for r in table.walk() if r.tag == 'tr']
    title = [clean(n.text()) for n in table.elements() if n.tag == 'caption']
    lines = []
    headers = []
    complex_headers = False
    for row in rows:
        cells = [c for c in row.elements() if c.tag in {'td', 'th'}]
        if not cells:
            continue
        values = [clean(c.text()) for c in cells]
        if all(c.tag == 'th' for c in cells):
            complex_headers |= bool(headers)
            headers = values
        complex_headers |= any(c.attrs.get(k, '1') != '1' for c in cells for k in ('rowspan', 'colspan'))
        lines.append(' | '.join(values))
    if not lines:
        return
    footers = {clean(r.text()) for n in table.elements() if n.tag == 'tfoot' for r in n.walk() if r.tag == 'tr'}
    if complex_headers or footers or not headers:
        yield '\n'.join(filter(None, [*title, *lines, *notes])), [table]
        return
    for row in rows:
        cells = [c for c in row.elements() if c.tag in {'td', 'th'}]
        if not any(c.tag == 'td' for c in cells):
            continue
        values = [clean(c.text()) for c in cells]
        body = ' | '.join((h + ' : ' if h else '') + v for h, v in zip(headers, values)) if len(headers) == len(values) else ' | '.join(headers) + '\n' + ' | '.join(values)
        yield '\n'.join(filter(None, [*title, body, *notes])), [row, *(n for n in table.elements() if n.tag in {'thead', 'caption'})]


def page_passages(html, kind):
    page = Page(html)
    nodes = list(page.root.walk(find_body=True))
    ids = {n.attrs['id']: n for n in nodes if n.attrs.get('id')}
    bodies = [n for n in nodes if 'data-search-body' in n.attrs]
    if not bodies:
        bodies = [n for n in nodes if 'prose' in n.attrs.get('class', '').split()]
    if not bodies and kind == 'dossier':
        bodies = [n for n in nodes if n.tag == 'article'][:1]
    if not bodies and kind not in {'mesure', 'source', 'candidat', 'theme', 'vote', 'question', 'indicateur', 'breve', 'simulateur', 'territoire', 'droit', 'repere'}:
        bodies = [n for n in nodes if n.tag == 'article'] or [n for n in nodes if n.tag == 'main']
    for body in bodies:
        heading, anchor = '', body.attrs.get('id', '')

        def visit(node):
            nonlocal heading, anchor
            for pos, part in enumerate(node.children):
                if not isinstance(part, Element) or part.hidden():
                    continue
                if part.tag in {'h1', 'h2', 'h3', 'h4', 'h5', 'h6'}:
                    heading, anchor = clean(part.text()), part.attrs.get('id') or body.attrs.get('id', '')
                    continue
                if part.tag == 'table':
                    note_ids = part.attrs.get('aria-describedby', '').split()
                    note_ids += [n.attrs['href'][1:] for n in part.walk() if n.tag == 'a' and (n.attrs.get('href') or '').startswith('#')]
                    note_nodes = [ids[k] for k in dict.fromkeys(note_ids) if k in ids]
                    following = next((s for s in node.children[pos + 1:] if isinstance(s, Element)), None)
                    if following and (following.tag in {'p', 'small', 'figcaption'} or following.attrs.get('role') == 'note'):
                        note_nodes.append(following)
                    texts = ((value, [*group, *note_nodes]) for value, group in table_lines(part, list(dict.fromkeys(clean(n.text()) for n in note_nodes))))
                elif 'data-search-passage' in part.attrs or part.tag in {'p', 'blockquote', 'li', 'dd', 'figcaption'}:
                    if any(n.attrs.get('rel') == 'license' for n in part.walk()):
                        continue
                    texts = [(clean(part.text()), [part])]
                else:
                    yield from visit(part)
                    continue
                for value, group in texts:
                    if value:
                        original = clean(group[0].text()) if part.tag == 'table' else value
                        fragment = part.attrs.get('id') or anchor or ':~:text=' + quote(' '.join(original.split()[:9]), safe='')
                        yield heading, fragment, value, cited_links(group)
        yield from visit(body)


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n').encode()


def index_english_stories(site):
    # Only the version-matched translations published by Astro are eligible.
    # This vocabulary locates originals, never supplies a quotation.
    path = site / 'api/presentations-en.json'
    edition = json.loads(path.read_bytes())
    for section, kind in [('explainers', 'explainer'), ('briefs', 'breve')]:
        for item in edition.get(section, []):
            if section == 'briefs' and item.get('coverage') != 'full':
                continue
            slug = item['id']
            if not re.fullmatch(r'[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*', slug) or item['url'] != f'/en/{section}/{slug}/':
                raise ValueError(f'Invalid path in English {section}')
            page = site / 'en' / section / slug / 'index.html'
            words = set()
            for heading, _, text, _ in page_passages(page.read_text(encoding='utf-8'), kind):
                words.update(re.findall(r'[^\W_]+', (heading + ' ' + text).lower()))
            if not words:
                raise ValueError(f'No English text for {section}/{slug}')
            item['searchTerms'] = ' '.join(sorted(words))
            if len(item['searchTerms'].encode()) > 32 * 1024:
                raise ValueError(f'English vocabulary too large for {section}/{slug}')
    path.write_bytes(encoded(edition))


def measure_passages(corpus, sources, verified, emit):
    """Keep the original quotation separate from the fiche's editorial locator."""
    versions = {(v['measureId'], v['number']): v['id'] for v in corpus['versions']}
    linked, count = set(), 0
    for measure in corpus['measures']:
        mid, revision = measure['id'], measure['revision']
        version = versions[(mid, revision)]
        parent = 'mesure-' + mid
        url = 'https://polradar.fr/mesures/' + mid + '/#version-' + str(revision)
        archived = measure['scope'] == 'archive'
        for pos, ref in enumerate(measure['sourceRefs']):
            sid, locator, anchor = ref['sourceId'], ref['locator'], ref.get('fragment') or ''
            source = sources[sid]
            source_url = source['url'].split('#')[0] + '#' + anchor if anchor else source['url']
            binding = dict(source=sid, version=version, position=pos)
            resolved = verified.get((sid, mid, revision, locator, anchor))
            if resolved:
                passage, found = resolved
                if found['fragment']:
                    source_url = source['url'].split('#')[0] + '#' + found['fragment']
                if passage:
                    emit(parent, 'citation-originale', passage['texte'], locator, source_url,
                         source['title'], archived, binding=binding)
                binding = {**binding, 'termes': found['termes']}
            # Older clients already understand this row as editorial text on
            # Polradar. New clients use the binding for the original document.
            emit(parent, 'texte-editorial', locator, locator, url, measure['title'], archived,
                 refs=[{'document': source['title'], 'url': source_url}], binding=binding)
            linked.add(sid)
            count += 1
    return linked, count


def build(site, data):
    catalogue = json.loads((site / 'api/recherche.json').read_bytes())
    documents = {row['id']: row for row in catalogue}
    sources = {row['id']: row for row in json.loads((data / 'sources.json').read_bytes())}
    destination = site / 'api/passages'
    destination.mkdir(exist_ok=True)
    shards, buffer, seen, originals, full = [], bytearray(), set(), set(), {}

    def flush():
        if buffer:
            digest = hashlib.sha256(buffer).hexdigest()
            (destination / (digest + '.txt')).write_bytes(buffer)
            shards.append(digest)
            buffer.clear()

    def emit(parent, nature, text, locator, url, document, archive=False, refs=(), binding=None):
        key = (parent, nature, locator, text, url, archive, tuple((r['url'], r['document']) for r in refs),
               (binding['source'],binding['version'],binding['position']) if binding else None)
        if key in seen:
            return
        if parent not in documents or not text.strip() or not document.strip() or not locator.strip():
            raise ValueError(f'Passage incomplet pour {parent}')
        if not public_url(url):
            raise ValueError(f'Lien de passage invalide pour {parent}')
        record = dict(parent=parent, nature=nature, texte=text, repere=locator, url=url, document=document, archive=archive, references=refs)
        if binding:
            record['rattachement'] = binding
        line = encoded(record)
        if len(line) > 48 * 1024:
            raise ValueError(f'Passage trop long pour être restitué intégralement : {parent}')
        if len(buffer) + len(line) > SHARD_BYTES:
            flush()
        buffer.extend(line)
        seen.add(key)

    for row in catalogue:
        url = urlsplit(row['url'])
        if url.scheme or url.netloc or url.fragment or row['type'] in {'mesure', 'source'}:
            continue
        if not re.fullmatch(r'/(?:[A-Za-z0-9_-]+/)+', url.path):
            continue
        path = site / url.path.strip('/') / 'index.html'
        if path.is_file():
            for heading, fragment, value, refs in page_passages(path.read_text(encoding='utf-8'), row['type']):
                emit(row['id'], 'texte-editorial', value, heading or row['title'],
                     'https://polradar.fr' + url.path + '#' + fragment, row['title'], refs=refs)

    for state in json.loads((data / 'proposal-evolution.json').read_bytes())['states']:
        ref = state['source']
        if ref.get('quote') and ref.get('locator'):
            parent = 'evolution-' + state['trackId']
            emit(parent, 'citation-originale', ref['quote'], ref['locator'], ref['url'], ref['title'], state['scope'] == 'archive')
            registered = sources.get(ref['id'])
            if registered and registered['url'].split('#')[0] == ref['url'].split('#')[0]:
                emit('source-' + ref['id'], 'citation-originale', ref['quote'], ref['locator'], ref['url'], ref['title'], state['scope'] == 'archive')
                originals.add(ref['id'])
    by_url = {}
    for key, source in sources.items():
        by_url.setdefault(source['url'].split('#')[0], []).append(key)
    for row in json.loads((data / 'economic-statements.json').read_bytes()):
        ref = row['statement']
        if row.get('quote'):
            locator = ' · '.join(filter(None, [row['speaker'], ref['date']]))
            emit('verification-' + row['id'], 'citation-originale', row['quote'], locator, ref['url'], ref['title'])
            for key in by_url.get(ref['url'].split('#')[0], []):
                emit('source-' + key, 'citation-originale', row['quote'], locator, ref['url'], ref['title'])
                originals.add(key)
    verified = {}
    for file in sorted((data / 'passages-sources').glob('*.json')):
        key = file.stem
        record = json.loads(file.read_bytes())
        automatic = record.get('origine') == 'collecte-verifiee'
        source = sources.get(key)
        if automatic and (not source or record.get('urlOriginal') != source['url'].split('#')[0]):
            continue  # The registered URL changed; an old capture cannot follow it.
        if not source:
            raise ValueError(f'Source de transcription inconnue : {key}')
        if automatic and not re.fullmatch(r'[a-f0-9]{64}',record.get('sha256Original','')):
            raise ValueError(f'Empreinte de la pièce absente : {key}')
        level = record['couverture']
        if level not in ('extraits', 'texte-integral') or not isinstance(record['passages'], list) or not record['passages']:
            raise ValueError(f'Couverture de transcription invalide : {key}')
        if level == 'texte-integral':
            if not public_url(record['licence']) or not re.fullmatch(r'[a-f0-9]{64}', record['sha256Original']):
                raise ValueError(f'Provenance du texte intégral absente : {key}')
            full[key] = {'licence': record['licence'], 'sha256Original': record['sha256Original']}
        for passage in record['passages']:
            if set(passage) != {'texte', 'repere', 'fragment'} or not all(isinstance(s, str) for s in passage.values()):
                raise ValueError(f'Transcription invalide : {key}')
            url = source['url'].split('#')[0]
            if passage['fragment']:
                url += '#' + passage['fragment']
            emit('source-' + key, 'citation-originale', passage['texte'], passage['repere'], url, source['title'], source['kind'] == 'archive')
            originals.add(key)
        if automatic:
            by_hash = {hashlib.sha256(p['texte'].encode()).hexdigest():p for p in record['passages']}
            for binding in record['rattachements']:
                fingerprint = binding['empreinte']
                terms = binding['termes']
                if (not re.fullmatch(r'[a-f0-9]{64}',fingerprint) or type(binding['version']) is not int
                        or not isinstance(terms,list) or len(terms)>24 or any(not isinstance(t,str) or not t.isalnum() or len(t)>100 for t in terms)):
                    raise ValueError(f'Rattachement de passage invalide : {key}')
                lookup = (key,binding['fiche'],binding['version'],binding['repere'],binding['ancreFiche'])
                verified[lookup] = (by_hash.get(fingerprint),binding)
    if any(row['type']=='mesure' for row in catalogue):
        corpus = json.loads((site / 'api/corpus.json').read_bytes())
        linked, locators = measure_passages(corpus, sources, verified, emit)
    else:
        linked, locators = set(), 0
    flush()
    manifest = encoded(dict(version=1, lots=shards, passages=len(seen), textesIntegraux=full, sourcesAvecExtrait=len(originals) - len(full),
                            sourcesNoticeSeule=len(set(sources) - originals - linked), sourcesAvecReperesSeuls=len(linked-originals),
                            sourcesAvecRepereDeFiche=len(linked), reperesDeFiches=locators))
    (destination / 'catalogue.json').write_bytes(manifest)
    return hashlib.sha256(manifest).hexdigest()


if __name__ == '__main__':
    if sys.argv[2:] == ['--english']:
        index_english_stories(Path(sys.argv[1]))
    else:
        print(build(Path(sys.argv[1]), ROOT / 'src/data'))
