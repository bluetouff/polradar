import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type {
  HistoryManifest,
  HistoryMenu,
  HistoryVersion,
} from '../../src/lib/history-packs';
import type { ComparisonRange } from '../../src/lib/comparison-data-types';
import type { MeasureVersion } from '../../src/lib/data';

const sha256 = (body: Buffer) =>
  createHash('sha256').update(body).digest('hex');
function resource(digest: string) {
  assert.match(digest, /^[a-f0-9]{64}$/);
  const bytes = readFileSync('dist/data/historique/' + digest + '.json');
  assert.equal(sha256(bytes), digest);
  return bytes;
}

test('les deux menus donnent accès à chaque état du corpus et à ses traductions exactes', () => {
  const originals = readFileSync('dist/api/corpus.json');
  const translations = readFileSync('dist/api/presentations-en.json');
  const corpus = JSON.parse(originals.toString());
  const book = JSON.parse(translations.toString());
  function read(file: Buffer, [start, length, digest]: ComparisonRange) {
    const slice = file.subarray(start, start + length);
    assert.equal(slice.length, length);
    assert.equal(sha256(slice), digest);
    return JSON.parse(slice.toString());
  }
  const copies = new Map<string, { title: string; summary: string }>(
    book.policies.map((row: { versionId: string }) => [row.versionId, row]),
  );
  const versions = Map.groupBy(
    corpus.versions as MeasureVersion[],
    (row) => row.measureId,
  );
  for (const root of ['historique', 'en/history']) {
    const html = readFileSync('dist/' + root + '/index.html', 'utf8');
    const plain = resource(html.match(/data-menu="([a-f0-9]{64})"/)![1]);
    const compressed = resource(
      html.match(/data-menu-gzip="([a-f0-9]{64})"/)![1],
    );
    assert.deepEqual(
      gunzipSync(Buffer.from(JSON.parse(compressed.toString()), 'base64')),
      plain,
    );
    const menu: HistoryMenu = JSON.parse(plain.toString());
    const seen = new Set<string>();
    for (const { manifest, choices } of menu) {
      const { pack, ranges }: HistoryManifest = JSON.parse(
        resource(manifest).toString(),
      );
      const file = resource(pack.digest);
      assert.equal(file.byteLength, pack.length);
      for (const { id } of choices) {
        assert(!seen.has(id));
        seen.add(id);
        const range = ranges[id];
        let rows: HistoryVersion[];
        if (Array.isArray(range)) {
          rows = read(file, range);
        } else {
          const row = read(originals, range.original);
          if (range.translation) {
            const copy = read(translations, range.translation);
            assert.equal(copy.id, id);
            assert.equal(copy.versionId, row.id);
            row.english = {
              title: copy.title,
              summary: copy.summary,
              href: copy.detailUrl,
            };
          }
          rows = [row];
        }
        assert.deepEqual(
          rows.map(({ english, fields, ...row }) => row),
          versions.get(id)?.toSorted((a, b) => a.number - b.number),
        );
        for (const row of rows) {
          const copy = copies.get(row.id);
          assert.equal(row.english?.title, copy?.title);
          assert.equal(row.english?.summary, copy?.summary);
          assert.deepEqual(row.fields, book.historyFields[row.id]);
        }
      }
    }
    assert.deepEqual(seen, new Set(versions.keys()));
  }
});
