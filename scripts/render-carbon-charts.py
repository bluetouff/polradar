"""Produce standalone Carbon images alongside the original chart publications."""
import json
from pathlib import Path
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / 'dist'
PALETTE = json.loads((ROOT / 'src/lib/chart-palette.json').read_text(encoding='utf-8'))
COLORS = {color: target for target, sources in PALETTE.items() for color in sources}
SVG = 'http://www.w3.org/2000/svg'
ET.register_namespace('', SVG)


def render(source):
    tree = ET.parse(source)
    if tree.getroot().tag != f'{{{SVG}}}svg':
        raise ValueError(f'Graphique SVG attendu : {source.name}')
    for element in tree.iter():
        for key in ('fill', 'stroke', 'stop-color', 'color'):
            ink = element.get(key)
            if ink is None or ink == 'none' or ink.startswith('url(#'):
                continue
            # Reuse the same palette as the browser, including gradients and map keys.
            # An unknown paint should be reviewed before a new chart goes live.
            element.set(key, COLORS[ink.lower()])
    # Keep labels without their own fill legible on dark paper.
    tree.getroot().attrib.setdefault('fill', '#fafafa')
    destination = DIST / 'carbone' / source.relative_to(DIST)
    destination.parent.mkdir(exist_ok=True, parents=True)
    tree.write(destination, encoding='utf-8')


for directory in ('graphiques', 'comparer/retraites', 'radar/parcours',
                  'en/radar/paths', 'en/polls/charts', 'en/studio'):
    for path in (DIST / directory).rglob('*.svg'):
        render(path)
