"""Publish the GoAccess 1.12 HTML export within the existing private CSP."""
import base64
import hashlib
from html import escape, unescape
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import time

ASSETS = ('goaccess.woff', 'goaccess.css', 'goaccess.js', 'goaccess.html')
DATA_MARKER = 'var json_data='
MAX_ASSET_BYTES = 20 * 1024 * 1024
NATIVE_REFRESH_SECONDS = 3600
NATIVE_TIMEOUT_SECONDS = 235


class NativeDocument(HTMLParser):
    def __init__(self):
        super().__init__()
        self.template = None
        self.templates = {}
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        if tag != 'script':
            return
        attrs = dict(attrs)
        if attrs.get('type') == 'text/template' and re.fullmatch(r'tpl-[a-z-]+', attrs.get('id', '')):
            self.template = attrs['id']
            if self.template in self.templates:
                raise ValueError('Duplicate GoAccess template')
            self.templates[self.template] = ''
        else:
            self.scripts.append(attrs)

    def handle_data(self, data):
        if self.template:
            self.templates[self.template] += data

    def handle_endtag(self, tag):
        if tag == 'script':
            self.template = None


def prepare_data(script, panels, qualify_label):
    before, marker, after = script.partition(DATA_MARKER)
    if not marker:
        raise ValueError('Unexpected GoAccess data marker')
    data, length = json.JSONDecoder().raw_decode(after)
    if DATA_MARKER in after[length:] or set(data) - {'general', *panels} or data['general']['log_path'] != ['STDIN']:
        raise ValueError('Unexpected GoAccess panels or log paths')

    def protect_rows(rows, panel):
        for row in rows:
            # GoAccess passes labels to its own table templates as HTML. Decode
            # its escapes once, apply the same qualification as the JSON report,
            # then encode the text before handing it back to GoAccess.
            value = unescape(row['data'])
            if panel != 'visitors':
                row['data'] = escape(qualify_label(value, panel), quote=True)
            if 'items' in row:
                protect_rows(row['items'], panel)

    for panel in panels:
        if panel in data:
            protect_rows(data[panel]['data'], panel)
    return before + marker + json.dumps(data, ensure_ascii=True, separators=(',', ':')) + after[length:]


def adapt_native(directory, panels, qualify_label, templates_path):
    html = (directory / 'goaccess.html').read_text(encoding='utf-8')
    script = (directory / 'goaccess.js').read_text(encoding='utf-8')
    css = (directory / 'goaccess.css').read_text(encoding='utf-8')
    document = NativeDocument()
    document.feed(html)
    document.close()
    templates = json.loads(templates_path.read_text(encoding='utf-8'))
    if document.scripts != [{'src': 'goaccess.js'}] or set(templates) != set(document.templates):
        raise ValueError('Unexpected GoAccess HTML export')
    for key, source in document.templates.items():
        digest = hashlib.sha256(source.encode()).hexdigest()
        if digest != templates[key]['sha256']:
            raise ValueError('GoAccess template does not match the precompiled version')

    script = prepare_data(script, panels, qualify_label)
    # GoAccess still renders its own components. Its 13 constant Hogan templates
    # are compiled ahead of time so the browser does not need dynamic evaluation.
    for key in templates:
        if key == 'tpl-chart-tooltip':
            call, count = 'Hogan.compile(template)', 3
        else:
            call, count = f"this.tpl($('#{key}').innerHTML)", 1
        if script.count(call) != count:
            raise ValueError('Unexpected GoAccess template invocation')
        script = script.replace(call, f"new Hogan.Template(polradarTemplates['{key}'])")
    if script.count('Hogan.compile(tpl)') != 1:
        raise ValueError('Unexpected GoAccess compiler entry')
    script = script.replace('return Hogan.compile(tpl);', "throw Error('Use a precompiled GoAccess template');")
    prefix = 'const polradarTemplates = {\n' + ',\n'.join(
        f'{json.dumps(key)}: {template["code"]}' for key, template in templates.items()
    ) + '\n};\n'

    # Keep executable assets and fonts same-origin. GoAccess uses an embedded
    # Font Awesome WOFF and a legacy, unused Bootstrap icon font declaration.
    font = re.findall(r'url\(data:application/font-woff;charset=utf-8;base64,([A-Za-z0-9+/=]+)\)', css)
    if len(font) != 1:
        raise ValueError('Unexpected GoAccess font')
    woff = base64.b64decode(font[0], validate=True)
    if not woff.startswith(b'wOFF'):
        raise ValueError('Invalid GoAccess font')
    css = css.replace(f'url(data:application/font-woff;charset=utf-8;base64,{font[0]})', 'url(goaccess.woff)')
    css = re.sub(r"""@font-face\s*\{\s*font-family:\s*['"]Glyphicons Halflings['"];[^{}]+\}""", '', css)
    css += """
.polradar-generated-time { margin-left: auto; }
.initial-drag-handle { visibility: hidden; }
[data-tree-depth="1"] { --tree-depth: 1; }
[data-tree-depth="2"] { --tree-depth: 2; }
[data-tree-depth="3"] { --tree-depth: 3; }
"""
    html = re.sub(r"<link rel='(?:icon|apple-touch-icon)' href='data:[^']+'[^>]*>", '', html)
    html = html.replace("<div style='margin-left: auto;'>", "<div class='polradar-generated-time'>")
    html = html.replace(" style='display:block' id='last-updated'", " id='last-updated'")
    html = html.replace("</title>", "</title><link rel='icon' href='/favicon.ico'>", 1)
    # Keep the fingerprinted, inert template elements. Native chart callbacks
    # still look up the tooltip element before rendering its precompiled form.
    return dict(zip(ASSETS, (woff, css.encode(), (prefix + script).encode(), html.encode()), strict=True))


def publish_native(report, log_dir, access_logs, spool_logs, run_goaccess, panels, qualify_label, deadline):
    target = report.parent / 'native'
    target.mkdir(mode=0o750, exist_ok=True)
    meta = target.lstat()
    if not stat.S_ISDIR(meta.st_mode) or meta.st_uid != os.geteuid() or meta.st_mode & 0o027:
        raise ValueError('Unsafe native report directory')
    page = target / 'goaccess.html'
    try:
        current = page.lstat()
    except FileNotFoundError:
        pass
    else:
        if not stat.S_ISREG(current.st_mode) or current.st_uid != os.geteuid():
            raise ValueError('Unsafe native report')
        if all((target / name).is_file() for name in ASSETS) and 0 <= time.time() - current.st_mtime < NATIVE_REFRESH_SECONDS:
            return

    deadline = min(deadline, time.monotonic() + NATIVE_TIMEOUT_SECONDS)
    with tempfile.TemporaryDirectory(dir=target, prefix='.native-') as name:
        staging = Path(name)
        with tempfile.TemporaryFile(dir=staging) as spool:
            if not spool_logs(log_dir, access_logs(log_dir), spool, deadline=deadline):
                return
            run_goaccess(spool, staging / 'goaccess.html', False, deadline=deadline, native=True)
        for file in ('goaccess.html', 'goaccess.js', 'goaccess.css'):
            if (staging / file).stat().st_size > MAX_ASSET_BYTES:
                raise ValueError('GoAccess asset exceeds its bound')
        assets = adapt_native(staging, panels, qualify_label, Path(__file__).with_name('native-templates.json'))
        # Publish the document last. CSS and the WOFF are stable for the same
        # report format. The script carries the whole snapshot and its templates.
        for file, value in assets.items():
            ready = staging / (file + '.ready')
            with ready.open('xb') as output:
                output.write(value)
                output.flush()
                os.fsync(output.fileno())
        for file in ASSETS:
            os.replace(staging / (file + '.ready'), target / file)
