import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rssDocuments, rssPageBytes } from '../src/lib/rss-xml.mjs';

const item = (id, description) => ({
  title: 'Une <mesure> & son coût',
  description,
  url: 'https://polradar.fr/historique/?mesure=exemple&apres=' + id,
  guid: 'https://polradar.fr/mesures/exemple/#version-' + id,
  day: '2026-01-02',
  timestamp: null,
});
const render = (items) =>
  rssDocuments(items, 'Polradar', '/', 'Publications', 'fr', true);

test('Les pages RSS comptent les octets XML et conservent les entrées de même date dans leur ordre', () => {
  const items = Array.from({ length: 12 }, (_, i) =>
    item(i + 1, '€&'.repeat(35000)),
  );
  const pages = render([...items]);
  assert.equal(pages.length, items.length);
  for (const [index, xml] of pages.entries()) {
    assert.ok(Buffer.byteLength(xml) <= 512 * 1024);
    assert.ok(xml.includes('<guid>' + items[index].guid + '</guid>'));
    assert.equal(xml.split('<item>').length, 2);
    assert.ok(xml.includes('Une &lt;mesure&gt; &amp; son coût'));
    assert.ok(xml.includes('€&amp;'.repeat(35000)));
    assert.ok(xml.includes('mesure=exemple&amp;apres='));
    assert.ok(!xml.includes('<pubDate>'));
    assert.equal(xml.includes('rel="previous"'), index > 0);
    assert.equal(xml.includes('rel="next"'), index < pages.length - 1);
  }
});

test('Le flux vide reste lisible et une entrée hors budget bloque la génération', () => {
  const [empty] = render([]);
  assert.ok(empty.endsWith('</channel></rss>'));
  assert.ok(!empty.includes('rel="next"'));
  assert.throws(
    () => render([item(1, 'x'.repeat(rssPageBytes))]),
    /taille maximale/,
  );
});
