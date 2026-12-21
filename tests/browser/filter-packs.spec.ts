import { test, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import {
  documentEntries,
  proposalEntries,
} from '../../src/lib/catalogue-entries';
import { sourceTitle } from '../../src/lib/english-source-titles';
import { matchesSearchFilters } from '../../src/lib/features.mjs';
import type {
  ComparisonRange,
  ComparisonPack,
} from '../../src/lib/comparison-data-types';
import type { SearchEntry } from '../../src/lib/search';

function sha(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex');
}
function resource(hash: string) {
  assert.match(hash, /^[a-f0-9]{64}$/);
  const bytes = readFileSync('dist/data/filtres/' + hash + '.json');
  assert.equal(sha(bytes), hash);
  return bytes;
}
function decode(bytes: Buffer) {
  return JSON.parse(
    gunzipSync(Buffer.from(JSON.parse(bytes.toString()), 'base64')).toString(),
  );
}
function catalogue(path: string) {
  const html = readFileSync('dist/' + path + '/index.html', 'utf8');
  return decode(
    resource(
      html.match(/<meta name="polradar-filter" content="([a-f0-9]{64})">/)![1],
    ),
  );
}

test('every page block retains source order, facets, versions and translations', () => {
  const corpus = JSON.parse(readFileSync('dist/api/corpus.json', 'utf8'));
  const book = JSON.parse(
    readFileSync('dist/api/presentations-en.json', 'utf8'),
  );
  const search: SearchEntry[] = JSON.parse(
    readFileSync('dist/api/recherche.json', 'utf8'),
  );
  const proposals = proposalEntries(corpus, book);
  const english = documentEntries(search, book);
  for (const path of ['mesures', 'en/proposals', 'recherche', 'en/search']) {
    const index = catalogue(path);
    const documents = path === 'recherche' || path === 'en/search';
    const original: Partial<SearchEntry>[] = documents
      ? search
      : corpus.measures;

    if (path !== 'mesures')
      assert.equal(index.context.revision, book.sourceCommit);
    if (path !== 'en/search')
      assert.deepEqual(catalogue(path + '/page/2'), index);
    assert.equal(index.filters.length, original.length);
    type Pack = ComparisonPack & { ranges: ComparisonRange[] };
    const files = (index.files as Pack[]).map((file) => {
      const bytes = resource(file.digest);
      assert.equal(bytes.length, file.length);
      const blocks = JSON.parse(bytes.toString());
      return file.ranges.flatMap(([offset, length, hash], j) => {
        const part = bytes.subarray(offset, offset + length);
        assert.equal(sha(part), hash);
        assert.equal(JSON.parse(part.toString()), blocks[j]);
        return decode(part);
      });
    });
    const size = index.blockSize * index.blocksPerFile;
    const rows = original.map((_, i) => {
      const position = i + (index.offsets?.[i] ?? 0);
      return files[Math.floor(position / size)][position % size];
    });
    for (const [i, row] of original.entries()) {
      for (const field of [
        'candidate',
        'candidates',
        'theme',
        'themes',
        'type',
        'year',
        'scope',
        'birthUntil',
      ] as const)
        assert.deepEqual(index.filters[i][field], row[field]);
      if (row.birthUntil) assert.equal(index.filters[i].title, row.title);
      if (path === 'recherche') {
        const fr = rows[i].fr;
        for (const field of [
          'id',
          'type',
          'author',
          'withdrawnOn',
          'year',
          'theme',
          'title',
          'url',
        ] as const)
          assert.equal(fr[field], row[field]);
        assert.equal(fr.text, (row.summary ?? row.text!).slice(0, 221));
      } else if (path === 'en/search') {
        assert.deepEqual(rows[i].en, JSON.parse(JSON.stringify(english[i])));
      } else {
        const { fr, en, ...card } = rows[i];
        if (path === 'en/proposals')
          assert.deepEqual(card, JSON.parse(JSON.stringify(proposals[i])));
        else assert.deepEqual(card, row);
      }
    }
  }
  const sources = catalogue('sources');
  assert.deepEqual(sources, corpus.sources);
  const en = catalogue('en/sources');
  assert.equal(en.length, sources.length);
  for (const [i, row] of sources.entries())
    assert.deepEqual(en[i], { ...row, label: sourceTitle(row.title, 'en') });
  assert.deepEqual(
    catalogue('engagements').engagements,
    corpus.engagements.filter((r: { scope: string }) => r.scope !== 'archive'),
  );
});

for (const path of [
  '/en/proposals/',
  '/mesures/',
  '/recherche/',
  '/en/search/',
]) {
  test(
    'bounded first page and no unfiltered downloads on ' + path,
    async ({ page }) => {
      const responses: import('@playwright/test').Response[] = [];
      page.on('response', (response) => {
        if (/^\/(api|data\/filtres)\//.test(new URL(response.url()).pathname))
          responses.push(response);
      });
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      const form = page.locator('main form').first();
      if (await form.locator('details.reader-options:not([open])').count())
        await form
          .locator('details.reader-options summary')
          .first()
          .press('Enter');
      await form.locator('select[name=candidate]').selectOption('melenchon');
      if (path === '/en/search/') {
        await form.locator('button[type=submit]').press('Enter');
        await expect(
          page.getByText('Document catalogue', { exact: true }),
        ).toBeVisible();
      } else
        await expect(
          page.locator('[data-catalogue-state=results]').first(),
        ).toBeVisible();
      expect(responses.length).toBeGreaterThan(1);
      let bytes = 0;
      for (const [i, response] of responses.entries()) {
        expect(new URL(response.url()).pathname).toMatch(
          /^\/data\/filtres\/[a-f0-9]{64}\.json$/,
        );
        expect(response.status()).toBe(i === 0 ? 200 : 206);
        bytes += (await response.body()).length;
      }
      expect(bytes).toBeLessThan(250000);
      if (path === '/en/search/') {
        await page
          .getByRole('button', { name: 'Next page', exact: true })
          .press('Enter');
        await expect(page.getByText(/documents · Page 2 of/)).toBeVisible();
        const downloading = page.waitForEvent('download');
        await page
          .getByRole('button', { name: 'Export matching documents (JSON)' })
          .click();
        const payload = JSON.parse(
          readFileSync(await (await downloading).path(), 'utf8'),
        );
        const book = JSON.parse(
          readFileSync('dist/api/presentations-en.json', 'utf8'),
        );
        const index: SearchEntry[] = JSON.parse(
          readFileSync('dist/api/recherche.json', 'utf8'),
        );
        const selected = index.filter((row) =>
          matchesSearchFilters(row, { candidate: 'melenchon' }),
        );
        assert.equal(payload.sourceCommit, book.sourceCommit);
        assert.deepEqual(
          payload.results,
          JSON.parse(JSON.stringify(documentEntries(selected, book))),
        );
      }
    },
  );
}
test('a corrupt block never triggers a full corpus download or replaces the static catalogue', async ({
  page,
}) => {
  const full: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/corpus.json')) full.push(req.url());
  });
  await page.route('**/data/filtres/*.json', async (route) => {
    if (!route.request().headers().range) return route.continue();
    const response = await route.fetch();
    const bytes = await response.body();
    bytes[10] ^= 1;
    await route.fulfill({ response, body: bytes });
  });
  await page.goto('/mesures/#candidate=philippe');
  await expect(page.locator('#resultats')).toHaveAttribute(
    'data-catalogue-state',
    'incompatible',
  );
  await expect(page.locator('#measure-results article')).toHaveCount(12);
  expect(full).toEqual([]);
});

test('successive range reads, a full-text search and another filter keep the same edition', async ({
  page,
}) => {
  const full: string[] = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/api/corpus.json')) full.push(req.url());
  });
  await page.goto('/mesures/#candidate=attal&theme=travail');
  const root = page.locator('#resultats');
  const first = page.locator('#measure-results h3').first();
  await expect(root).toHaveAttribute('data-catalogue-state', 'results');
  const before = await first.innerText();
  await page
    .locator('#measure-filters select[name=candidate]')
    .selectOption('philippe');
  await expect(first).not.toHaveText(before);
  const selected = await first.innerText();
  const input = page.locator('#measure-filters input[name=q]');
  await input.fill('zzzaucunefiche');
  await expect(root).toHaveAttribute('data-catalogue-state', 'empty', {
    timeout: 15000,
  });
  await input.clear();
  await expect(root).toHaveAttribute('data-catalogue-state', 'results');
  await expect(first).toHaveText(selected);
  expect(full).toEqual([]);
});

for (const path of ['/sources/', '/en/sources/', '/engagements/']) {
  test(
    'directory filters remain local and reuse one download on ' + path,
    async ({ page }) => {
      const files: string[] = [];
      page.on('request', (req) => {
        const p = new URL(req.url()).pathname;
        if (p.startsWith('/data/filtres/') || p === '/api/corpus.json')
          files.push(p);
      });
      await page.goto(path);
      const input = page.locator('form.filter-bar input');
      await input.fill('retraite');
      await expect(
        page.locator('[data-catalogue-state=results]'),
      ).toBeVisible();
      await input.fill('zzzaucunefiche');
      await expect(page.locator('[data-catalogue-state=empty]')).toBeVisible();
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(/^\/data\/filtres\/[a-f0-9]{64}\.json$/);
    },
  );
}
