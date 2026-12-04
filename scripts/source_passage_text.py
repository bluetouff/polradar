"""Locate editorial references in the publisher's text. Never infer a quotation."""
from collections import defaultdict
from dataclasses import dataclass
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unicodedata
from urllib.parse import quote, unquote, urldefrag, urljoin, urlsplit

WORD = re.compile(r"[^\W_]+", re.UNICODE)
ID = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
PAGE = re.compile(r'\b(?:pp?\.|pages?)\s*(\d{1,4})\b', re.I)
MAX_PAGES = 1024
MAX_TEXT = 8 << 20
MAX_MATCH_WORDS = 24
# Short original quotations are published with the locator. Additional located
# passages retain a page, fingerprint and search terms without copying the work.
SHORT_QUOTES_PER_SOURCE = 160
STOP = frozenset('avec aux dans des cette ces les est par pour ses son une leur leurs sur elle ils elles du de et la le au en a un si ne pas que ou ce il plus notre des d l'.split())
BLOCK_TAGS = set('body main article section div p li h1 h2 h3 h4 h5 h6 blockquote dt dd figcaption td th pre br tr'.split())
SKIP = set('script style header nav footer aside form button svg math noscript template iframe video audio'.split())
VOID = set('area base br col embed hr img input link meta param source track wbr'.split())


def words(text):
    return [unicodedata.normalize('NFKC', m.group()).casefold() for m in WORD.finditer(text)]


def clean(text):
    return ' '.join(text.split())


class Publication(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.stack = []
        self.pending = []
        self.segments = []
        self.skipped = 0
        self.canonical = ''

    def flush(self):
        value = clean(''.join(self.pending))
        self.pending.clear()
        if len(words(value)) >= 3:
            context = next((ident for _, _, ident in reversed(self.stack) if ident), '')
            primary = any(tag in ('main', 'article') for tag, _, _ in self.stack)
            prose = primary and any(tag in ('p','blockquote') for tag, _, _ in self.stack)
            self.segments.append((0, value, context, primary, prose))

    def handle_starttag(self, tag, attrs):
        at = dict(attrs)
        if tag=='link' and 'canonical' in (at.get('rel') or '').lower().split() and not self.canonical:
            self.canonical = at.get('href') or ''
        hidden = tag in SKIP or 'hidden' in at or at.get('aria-hidden') == 'true' or tag == 'head'
        if tag in BLOCK_TAGS or hidden:
            self.flush()
        if tag not in VOID:
            if len(self.stack) >= 300:
                raise ValueError('HTML trop imbriqué')
            self.stack.append((tag, hidden, at.get('id') or ''))
            self.skipped += int(hidden)

    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if tag not in VOID:
            self.handle_endtag(tag)

    def handle_endtag(self, tag):
        if tag in BLOCK_TAGS or tag in SKIP:
            self.flush()
        for i in range(len(self.stack)-1, -1, -1):
            if self.stack[i][0] == tag:
                self.skipped -= sum(x[1] for x in self.stack[i:])
                del self.stack[i:]
                break

    def handle_data(self, data):
        if not self.skipped:
            self.pending.append(data)


def pdf_child():
    import os
    import resource
    if sys.platform == 'linux':
        resource.setrlimit(resource.RLIMIT_AS, (768 << 20, 768 << 20))
    resource.setrlimit(resource.RLIMIT_CPU, (35, 40))
    resource.setrlimit(resource.RLIMIT_FSIZE, (MAX_TEXT * 2, MAX_TEXT * 2))
    from pypdf import PdfReader
    reader = PdfReader(sys.argv[2])
    if reader.is_encrypted or not 1 <= len(reader.pages) <= MAX_PAGES:
        raise ValueError('PDF chiffré ou nombre de pages hors limite')
    total = 0
    for i, page in enumerate(reader.pages, 1):
        content = page.extract_text() or ''
        total += len(content.encode())
        if total > MAX_TEXT:
            raise ValueError('Texte PDF trop volumineux')
        os.write(1, (json.dumps([i, content], ensure_ascii=False)+'\n').encode())


def segments(path, mime, document_url=''):
    with path.open('rb') as stream:
        is_pdf = stream.read(5) == b'%PDF-'
    if is_pdf:
        with tempfile.TemporaryFile() as output:
            subprocess.run([sys.executable, '-I', __file__, 'pdf', str(path)], stdin=subprocess.DEVNULL,
                           stdout=output, stderr=subprocess.DEVNULL, timeout=48, check=True)
            if output.tell() > MAX_TEXT * 2:
                raise ValueError('Texte PDF hors limite')
            output.seek(0)
            return [(page, clean(part), '', True, True) for line in output for page,text in [json.loads(line)]
                    for part in re.split(r'\n[ \t]*\n', text) if len(words(part)) >= 3]
    if mime in ('text/html','application/xhtml+xml'):
        parser = Publication()
        raw = path.read_bytes()
        charset = re.search(rb'''(?i)<meta\b[^>]{0,500}?charset\s*=\s*["']?([a-z0-9_-]+)''',raw[:4096])
        encoding = charset.group(1).lower() if charset else b'utf-8'
        supported = {b'utf-8':'utf-8-sig',b'utf8':'utf-8-sig',b'windows-1252':'cp1252',b'iso-8859-1':'iso-8859-1'}
        try:
            text = raw.decode(supported.get(encoding, 'utf-8-sig'), errors='strict')
        except UnicodeDecodeError:
            if charset:
                raise
            text = raw.decode('cp1252', errors='strict')
        parser.feed(text)
        parser.close()
        parser.flush()
        canonical = urldefrag(urljoin(document_url, parser.canonical)).url
        identified = bool(parser.canonical and document_url and
                          unquote(canonical).rstrip('/') == unquote(document_url).rstrip('/'))
        return [(p, v, a, primary, identified and prose) for p,v,a,primary,prose in parser.segments]
    if mime == 'text/plain':
        return [(0,clean(p),'') for p in re.split(r'\n\s*\n',path.read_text()) if len(words(p))>=3]
    return []


@dataclass
class Segment:
    page: int
    text: str
    anchor: str
    tokens: list
    bounds: list
    primary: bool
    identified: bool


def distinct_terms(tokens):
    return {t for t in tokens if 3 <= len(t) <= 100 and t not in STOP}


class SourceText:
    def __init__(self, blocks):
        self.blocks = []
        self.postings = defaultdict(list)
        for page, text, anchor, *flags in dict.fromkeys(blocks):
            if len(text) > MAX_TEXT:
                raise ValueError('Bloc de texte trop volumineux')
            tok = words(text)
            idx = len(self.blocks)
            self.blocks.append(Segment(page,text,anchor,tok,[m.span() for m in WORD.finditer(text)],
                                       bool(flags and flags[0]), bool(len(flags)>1 and flags[1])))
            for term in set(tok):
                self.postings[term].append(idx)
        self.size = sum(len(b.tokens) for b in self.blocks)

    def exact(self, needle, pages, anchor=''):
        if not needle or any(t not in self.postings for t in needle):
            return []
        best = min(needle, key=lambda t:len(self.postings[t]))
        out = []
        for i in self.postings[best]:
            seg = self.blocks[i]
            if pages and seg.page not in pages or anchor and seg.anchor != anchor:
                continue
            start = 0
            while start <= len(seg.tokens)-len(needle):
                try:
                    pos = seg.tokens.index(needle[0], start)
                except ValueError:
                    break
                if seg.tokens[pos:pos+len(needle)] == needle:
                    out.append((i,pos,pos+len(needle)))
                    if len(out)>64:
                        return out
                start = pos+1
        return out

    def locate(self, ref):
        frag, locator = ref['fragment'], ref['locator']
        is_pdf = any(b.page for b in self.blocks[:1])
        page_match = re.fullmatch(r'page=(\d{1,4})',frag) if is_pdf else None
        if not page_match and is_pdf:
            page_match = PAGE.search(locator)
        pages = {int(page_match.group(1))} if page_match else set()
        anchor = frag if re.fullmatch(r'[A-Za-z][A-Za-z0-9_.:-]{1,140}',frag) else ''
        marker = ':~:text='
        if marker in frag:
            spec = frag.split(marker,1)[1].split('&',1)[0].split(',')
            # A range and its prefix/suffix must all select the same occurrence.
            prefix = words(unquote(spec.pop(0)[:-1])) if len(spec)>1 and spec[0].endswith('-') else []
            suffix = words(unquote(spec.pop()[1:])) if len(spec)>1 and spec[-1].startswith('-') else []
            if not 1 <= len(spec) <= 2:
                return None
            first = words(unquote(spec[0]))
            last = words(unquote(spec[-1])) if len(spec)==2 else []
            if len(first)<2 or not distinct_terms(first):
                return None
            starts = self.exact(first,pages)
            ends_found = self.exact(last,pages) if last else []
            if len(starts)>64 or len(ends_found)>64:
                return None
            matches=[]
            for idx,a,b in starts:
                seg=self.blocks[idx]
                if prefix and seg.tokens[max(0,a-len(prefix)):a] != prefix:
                    continue
                ends=[end for i,start,end in ends_found if i==idx and b<=start<=b+64] if last else [b]
                for end in ends:
                    if not suffix or seg.tokens[end:end+len(suffix)]==suffix:
                        matches.append((idx,a,end))
            if len(matches)==1:
                return self.snippet(matches[0], 'fragment')
            # An ambiguous explicit fragment cannot be assigned to a different passage.
            return None
        # A description is an editorial aid to finding the original words. Only
        # a sufficiently long, unique verbatim run in the document is retained.
        for value in [*re.findall(r'«([^»]{12,500})»',locator),ref['title'],ref['description']]:
            tokens=words(value)[:180]
            if value not in (ref['title'], ref['description']) and len(
                    distinct_terms(tokens) & distinct_terms(words(ref['title']+' '+ref['description']))) < 2:
                continue
            if len(tokens)<4:
                continue
            lengths=sorted({min(18,len(tokens)),min(12,len(tokens)),min(8,len(tokens)),min(6,len(tokens))},reverse=True)
            for length in lengths:
                if length<6 and (value==ref['description'] or len(distinct_terms(tokens))<3):
                    continue
                options=set()
                for n in range(len(tokens)-length+1):
                    sample=tokens[n:n+length]
                    if len(distinct_terms(sample))<3:
                        continue
                    for typ in self.exact(sample,pages,anchor):
                        if any(t.isdecimal() for t in sample):
                            block = self.blocks[typ[0]]
                            a, b = typ[1:]
                            raw = block.text[block.bounds[a][0]:block.bounds[b-1][1]]
                            positions = list(WORD.finditer(value))
                            proposed = value[positions[n].start():positions[n+length-1].end()]
                            if re.sub(r'\s+', '', raw).casefold() != re.sub(r'\s+', '', proposed).casefold():
                                continue
                        options.add(typ)
                # Several overlapping windows on one occurrence are one match.
                if options:
                    ordered=sorted(options)
                    i,a,b=ordered[0]
                    if any(j!=i or start>b or a>stop for j,start,stop in ordered[1:]):
                        continue
                    return self.snippet((i,a,max(stop for _,_,stop in ordered)), 'correspondance-litterale')
        return None

    def snippet(self, match, method):
        idx,a,b=match
        block=self.blocks[idx]
        start,end=block.bounds[a][0],block.bounds[b-1][1]
        # Keep a short complete sentence when it fits. Every returned character
        # comes from a single contiguous publisher segment.
        left=max(block.text.rfind(mark,0,start) for mark in '.!?;')+1
        m=re.search(r'[.!?;](?:\s|$)',block.text[end:])
        right=end+m.start()+1 if m else len(block.text)
        if len(words(block.text[left:right]))<=MAX_MATCH_WORDS:
            value=block.text[left:right].strip()
        else:
            stop=min(b,a+MAX_MATCH_WORDS)
            value=block.text[start:block.bounds[stop-1][1]]
        if len(words(value))<3 or len(value)>600 or '\ufffd' in value:
            return None
        return {'texte':value,'page':block.page,'ancre':block.anchor,'methode':method}

    def document_excerpts(self, title, links):
        """Find passages in the document itself, without assigning them to a fiche."""
        terms = distinct_terms(words(title))
        subjects = set().union(*(distinct_terms(words(r['title'])) for r in links))
        ranked = []
        for i, block in enumerate(self.blocks):
            if len(block.tokens)<12:
                continue
            observed = distinct_terms(block.tokens)
            overlap = observed & terms
            if not block.identified and (len(overlap)<2 and not block.primary or len(observed & subjects)<3):
                continue
            for start in range(0,len(block.tokens),MAX_MATCH_WORDS):
                end=min(start+MAX_MATCH_WORDS,len(block.tokens))
                window=set(block.tokens[start:end])
                score=len(window & terms)+len(window & subjects)
                # The publisher's main/article landmark or a physical PDF
                # page can establish document-level provenance independently
                # of a translated or editorial title. Never bind this fallback
                # to a specific claim on a fiche.
                matched = len(window & subjects)>=3 and (window & overlap or block.primary)
                if end-start>=8 and (matched or block.identified and len(distinct_terms(window))>=7):
                    ranked.append((-score,i,start,end))
        seen=set()
        for _,i,start,end in sorted(ranked):
            if i in seen:
                continue
            hit=self.snippet((i,start,end),'document')
            if hit:
                seen.add(i)
                yield hit
                if len(seen)==3:
                    break


def extract_documents(docs, cache, output, report, stored, cache_paths, write_json):
    receipts=[]
    grouped=defaultdict(list)
    for key, d in docs.items():
        if not ID.fullmatch(key):
            raise ValueError('Identifiant de pièce invalide')
        grouped[urldefrag(d['source']['url']).url].append((key,d))
    for url, items in grouped.items():
        info=stored(cache,url)
        index=None
        reason=info['state'] if info else 'non-consultee'
        host=urlsplit(url).hostname or ''
        if reason=='received':
            if host in ('www.youtube.com','youtu.be','www.dailymotion.com','www.calameo.com','audios.lutte-ouvriere.org'):
                reason='support-sans-transcription-verifiee'
            else:
                try:
                    index=SourceText(segments(cache_paths(cache,url)[1],info['mime'],info.get('resolved') or url))
                    reason='aucune-correspondance-litterale'
                except (ValueError,OSError,subprocess.SubprocessError,RecursionError):
                    reason='extraction-indisponible'
        for key,d in items:
            out=output/(key+'.json')
            existing=json.loads(out.read_bytes()) if out.is_file() else {}
            if existing and existing.get('origine') != 'collecte-verifiee':
                receipts.append({'id':key,'etat':'transcription-editoriale-conservee'})
                continue
            matches=[]
            retained={}
            if index:
                # The cap applies to public wording, not to source/fiche navigation.
                budget=min(SHORT_QUOTES_PER_SOURCE, max(MAX_MATCH_WORDS,index.size//10))
                for ref in d['links']:
                    hit=index.locate(ref)
                    if not hit:
                        continue
                    value=hit['texte']
                    fragment='page='+str(hit['page']) if hit['page'] else (
                        ref['fragment'] if hit['methode']=='fragment' else hit['ancre'])
                    if not fragment:
                        fragment=':~:text='+quote(value,safe='')
                    loc=ref['locator'] or ('Page '+str(hit['page']) if hit['page'] else 'Passage du document')
                    identity=(hit['page'],value)
                    record={'fiche':ref['id'],'version':ref['version'],'repere':loc,'ancreFiche':ref['fragment'],
                            'fragment':fragment,'empreinte':hashlib.sha256(value.encode()).hexdigest(),
                            'termes':sorted(distinct_terms(words(value)))[:MAX_MATCH_WORDS]}
                    if identity not in retained and len(words(value))<=budget:
                        retained[identity]=dict(texte=value,repere=loc,fragment=fragment)
                        budget-=len(words(value))
                    matches.append(record)
                if not retained:
                    for hit in index.document_excerpts(d['source']['title'],d['links']):
                        value=hit['texte']
                        if len(words(value))>budget:
                            continue
                        page=hit['page']
                        loc='Page '+str(page) if page else 'Passage du document'
                        fragment='page='+str(page) if page else hit['ancre'] or ':~:text='+quote(value,safe='')
                        retained[(page,value)]=dict(texte=value,repere=loc,fragment=fragment)
                        budget-=len(words(value))
            if retained:
                write_json(out,{'couverture':'extraits','origine':'collecte-verifiee','urlOriginal':url,
                                'sha256Original':info['sha256'],'passages':list(retained.values()),'rattachements':matches})
                reason_this='extrait-verifie'
            else:
                reason_this=reason
                if existing and info and info['state']=='received':
                    # The piece was recaptured, or the fiche changed. Only files
                    # owned by the collector reach here, never a manual transcription.
                    out.unlink()
            receipts.append({'id':key,'etat':reason_this,'renvois':len(d['links']),'renvoisLocalises':len(matches),'citations':len(retained)})
    if report:
        write_json(report,receipts)
    print(f'{len(receipts)} sources, {sum(bool(r.get("citations")) for r in receipts)} avec des extraits vérifiés.',flush=True)
    return receipts


if __name__ == '__main__' and sys.argv[1:2]==['pdf']:
    pdf_child()
