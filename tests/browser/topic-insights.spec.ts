import { expect, test } from '@playwright/test';
import measures from '../../src/data/measures.json' with { type: 'json' };
import { pagePath, pageSize } from '../../src/lib/pagination';

const current = measures.filter(({ scope }) => scope !== 'archive');
const fiscal = current.filter(({ theme }) => theme === 'fiscalite');

function pageFor(records: typeof current, base: string, id: string) {
  const index = records.findIndex((m) => m.id === id);
  expect(index).toBeGreaterThanOrEqual(0);
  return pagePath(base, Math.floor(index / pageSize) + 1);
}

for (const en of [false, true]) {
  const base = en ? '/en/topics/budget/' : '/themes/fiscalite/';
  const record = (id: string) =>
    en
      ? '/en/records/' + id + '/#economic-context'
      : '/mesures/' + id + '/#repere-economique';

  test.describe(base + ' · Cartes Économie', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 800 },
    });

    test('la carte suit le chiffre, puis le clavier ouvre le graphique de la fiche', async ({
      page,
    }) => {
      const id = 'philippe-fiscalite-1';
      const target = '#' + id + '-v5';
      await page.goto(pageFor(fiscal, base, id) + target);
      const row = page.locator(target);
      const card = row.locator(
        (en ? 'p' : '.measure-quantities') +
          ' + a[data-economy="perspectives"]',
      );
      await expect(card).toHaveAttribute('href', record(id));
      await expect(card.locator('.figure b')).toHaveText(
        en ? ['5.1%', '115.7%'] : ['5,1 %', '115,7 %'],
      );
      await expect(card.locator('svg[role="img"]')).toHaveCount(2);
      await expect(
        row.locator(
          en ? '[data-economy] + details' : '[data-economy] + .measure-links',
        ),
      ).toHaveCount(1);
      await card.focus();
      await expect(card).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(
        (url) => url.pathname + url.hash === record(id),
      );
      await expect(page.locator('.economy-context')).toBeFocused();
      await expect(page.locator('[data-insight="blue"]')).toBeVisible();
    });

    test('deux mesures de dépenses conservent chacune leur lien, même après pagination', async ({
      page,
    }) => {
      for (const id of [
        'lisnard-economies-premiere-annee-regime',
        'retailleau-trajectoire-depenses-2032',
      ]) {
        await page.goto(pageFor(fiscal, base, id));
        const card = page.locator('#' + id + '-v1 [data-economy="hundred"]');
        await expect(card).toHaveAttribute('href', record(id));
        await expect(card.locator('.figure b')).toHaveText(
          en ? ['€91.16', '€8.84'] : ['91,16 €', '8,84 €'],
        );
        await expect(card.locator('.caption')).toContainText(
          en ? 'For every €100' : 'Sur 100 €',
        );
        expect(
          await card.evaluate(
            (node) =>
              node.scrollWidth <= node.clientWidth &&
              document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
    });

    test('la déclaration datée reste distincte de l’objectif et absente du catalogue général', async ({
      page,
    }) => {
      const id = 'herlin-prelevements-obligatoires';
      await page.goto(pageFor(fiscal, base, id));
      const row = page.locator('#' + id + '-v1');
      await expect(row.locator('h3')).toContainText(/35\s*%/);
      const card = row.locator('a[data-economy="speech"]');
      await expect(card).toHaveAttribute('href', record(id));
      await expect(card.locator('.figure b')).toHaveText(
        en ? ['43.6%', '48%'] : ['43,6 %', '48 %'],
      );
      await expect(card.locator('time')).toHaveCount(2);
      await page.goto(
        pageFor(current, en ? '/en/proposals/' : '/mesures/', id),
      );
      await expect(
        page.locator('a[href="' + record(id).split('#')[0] + '"]').first(),
      ).toBeVisible();
      await expect(page.locator('[data-economy]')).toHaveCount(0);
    });
  });
}
