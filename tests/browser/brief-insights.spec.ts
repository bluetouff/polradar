import { expect, test } from '@playwright/test';

const examples = {
  'bercy-mission-economistes-deficit-presidentielle-2027': 'hundred',
  'bnp-paribas-programmes-budget-retraites': 'perspectives',
  'lepen-retraites-premier-emploi': 'speech',
};

for (const en of [false, true]) {
  const root = en ? '/en/briefs/' : '/breves/';
  const day = root + (en ? 'editions/' : 'edition/');
  const fragment = en ? '#economic-context' : '#repere-economique';
  const label = en ? 'With charts' : 'Avec graphique';
  test.describe(root + ' · Avec graphique', () => {
    test('le filtre parcourt toutes les pages et restitue la page de départ', async ({
      page,
    }) => {
      const list = page.locator('#brief-charts');
      const cards = list.locator('.comparison-insight');
      const normal = page.locator('.brief-list > li > a');
      const pager = page.locator('.catalog-pager');
      const filter = page.getByRole('checkbox', { name: new RegExp(label) });
      await page.goto(root);
      const urls = await cards.evaluateAll((links) =>
        links.map((a) => a.getAttribute('href')),
      );
      expect(new Set(urls).size).toBe(urls.length);
      expect(urls.length).toBeGreaterThanOrEqual(Object.keys(examples).length);
      await pager
        .getByRole('link', { name: en ? 'Next page' : 'Page suivante' })
        .click();
      await expect(page).toHaveURL(root + 'page/2/#resultats');
      await expect(page.locator('#resultats')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(filter).toBeFocused();
      const original = await normal.allTextContents();
      expect(original.length).toBeGreaterThan(0);
      await expect(list).toBeHidden();
      await expect(filter).toHaveAccessibleName(label + ' ' + urls.length);
      await page.keyboard.press('Space');
      await expect(filter).toBeFocused();
      await expect(pager).toBeHidden();
      await expect(normal.first()).toBeHidden();
      await expect(list).toBeVisible();
      expect(
        await cards.evaluateAll((links) =>
          links.map((a) => a.getAttribute('href')),
        ),
      ).toEqual(urls);
      for (const [id, kind] of Object.entries(examples)) {
        const article = list
          .locator('li')
          .filter({ has: page.locator('a[href="' + root + id + '/"]') });
        await expect(
          article.locator('[data-economy="' + kind + '"]'),
        ).toHaveAttribute('href', root + id + '/' + fragment);
      }
      await filter.press('Space');
      await expect(pager).toBeVisible();
      await expect(normal).toHaveText(original);
      await expect(page).toHaveURL(root + 'page/2/#resultats');
      await filter.check();
      await cards.first().press('Enter');
      await expect(page).toHaveURL(urls[0]!);
      await expect(page.locator(fragment)).toBeFocused();
    });
    test.describe('sans JavaScript', () => {
      test.use({
        javaScriptEnabled: false,
        viewport: { width: 320, height: 820 },
      });
      test('les éditions filtrent seulement les brèves du jour et masquent le filtre sans résultat', async ({
        page,
      }) => {
        await page.goto(day + '2026-12-26/');
        const filter = page.getByRole('checkbox', { name: new RegExp(label) });
        await filter.press('Space');
        const items = page.locator('#brief-charts > li');
        await expect(items.first()).toBeVisible();
        await expect(filter).toHaveAccessibleName(
          label + ' ' + (await items.count()),
        );
        await expect(
          items.locator('[data-economy=hundred]').first(),
        ).toHaveAttribute(
          'href',
          root +
            'bercy-mission-economistes-deficit-presidentielle-2027/' +
            fragment,
        );
        expect(
          await items
            .locator('a:first-child time')
            .evaluateAll((nodes) =>
              nodes.map((el) => el.getAttribute('datetime')),
            ),
        ).toEqual(Array(await items.count()).fill('2026-12-26'));
        expect(
          await page
            .locator('#brief-charts')
            .evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        await filter.press('Space');
        await expect(
          page.locator('#edition-briefs .brief-cards'),
        ).toBeVisible();
        await page.goto(day + '2026-11-24/');
        await expect(
          page.locator('#edition-briefs .brief-cards'),
        ).toBeVisible();
        await expect(page.locator('#brief-chart-filter')).toHaveCount(0);
      });
    });
  });
}
