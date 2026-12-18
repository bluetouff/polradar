import { expect, test } from '@playwright/test';

const originPath = '/data/comparateur/';

for (const encoding of ['gzip', 'plain'] as const) {
  test(
    'le comparateur charge seulement les tranches de la sélection en ' +
      encoding,
    async ({ page, request }) => {
      if (encoding === 'plain') {
        await page.addInitScript(() => {
          Object.defineProperty(globalThis, 'DecompressionStream', {
            value: undefined,
          });
        });
      }
      const assets: { path: string; range: string }[] = [];
      await page.route('**/api/corpus.json', (route) => route.abort());
      page.on('request', (resource) => {
        const path = new URL(resource.url()).pathname;
        if (path.startsWith(originPath))
          assets.push({ path, range: resource.headers().range ?? '' });
      });
      await page.goto('/comparer/?theme=fiscalite&c=philippe,melenchon');
      await expect(page.locator('.comparison-card')).toHaveCount(2);
      await expect(page.locator('#comparison-theme-title')).toHaveText(
        'Fiscalité & budget',
      );
      const catalogueDigest = await page
        .locator('#compare-form')
        .getAttribute('data-catalogue');
      const cataloguePath = originPath + catalogueDigest + '.json';
      const catalogue = await (await request.get(cataloguePath)).json();
      const path = originPath + catalogue.themes.fiscalite + '.json';
      const manifest = await (await request.get(path)).json();
      const slices = [
        manifest.candidates.philippe.current,
        manifest.candidates.melenchon.current,
        ...(manifest.shared ? [manifest.shared] : []),
      ];
      const ranges = slices.map((slice) => {
        const [start, length] = slice[encoding];
        return 'bytes=' + start + '-' + (start + length - 1);
      });
      expect(assets.filter(({ range }) => !range)).toEqual([
        { path: cataloguePath, range: '' },
        { path, range: '' },
      ]);
      expect(
        assets
          .filter(({ range }) => range)
          .map(({ range }) => range)
          .sort(),
      ).toEqual(ranges.sort());
      expect(
        new Set(assets.filter(({ range }) => range).map(({ path }) => path)),
      ).toEqual(new Set([originPath + manifest[encoding].digest + '.json']));
      expect(
        slices.reduce((total, slice) => total + slice.gzip[1], 0),
      ).toBeLessThan(
        slices.reduce((total, slice) => total + slice.plain[1], 0),
      );
    },
  );
}
