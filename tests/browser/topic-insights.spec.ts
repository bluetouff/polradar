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

  const charts = base + (en ? 'with-charts/' : 'avec-graphique/');
  const filterName = en ? 'With charts' : 'Avec graphique';
  const next = en ? 'Next page' : 'Page suivante';
  const selector = en
    ? '.en-columns > .en-policy'
    : '.measure-list > .measure-row';

  test(
    base + ' · filtrer tout le thème et retrouver sa page de départ',
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      const start = pagePath(base, 6);
      await page.goto(start + '#resultats');
      const results = page.locator('#resultats');
      await expect(results).toBeFocused();
      const filter = page.locator('#topic-chart-filter');
      const rows = page.locator('#resultats').locator(selector);
      const previous = await rows.locator('h3').allTextContents();
      const total = Number(await filter.locator('span').innerText());
      expect(total).toBeGreaterThan(pageSize);
      await expect(filter).toHaveAccessibleName(filterName + ' ' + total);
      await filter.press('Enter');
      await expect(page).toHaveURL(charts + '?fromPage=6#resultats');
      await expect(filter).toHaveAccessibleName(
        new RegExp(en ? 'Remove filter' : 'Retirer le filtre'),
      );
      await expect(page.locator('meta[name=robots]')).toHaveAttribute(
        'content',
        /noindex/,
      );
      await expect(results).toBeFocused();
      await expect(results).toHaveAttribute('data-total', String(total));
      const links: (string | null)[] = [];
      for (let offset = 0; offset < total; offset += pageSize) {
        if (offset)
          await results
            .getByRole('link', { name: next })
            .first()
            .press('Enter');
        const size = Math.min(pageSize, total - offset);
        await expect(rows).toHaveCount(size);
        await expect(results).toBeFocused();
        const cards = rows.locator('a[data-economy]');
        await expect(cards).toHaveCount(size);
        links.push(
          ...(await cards.evaluateAll((nodes) =>
            nodes.map((node) => node.getAttribute('href')),
          )),
        );
        await expect(filter).toHaveJSProperty(
          'href',
          new URL(start + '#resultats', page.url()).href,
        );
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      expect(new Set(links).size).toBe(total);
      for (const id of [
        'philippe-fiscalite-1',
        'herlin-prelevements-obligatoires',
        'retailleau-trajectoire-depenses-2032',
      ])
        expect(links).toContain(record(id));
      await page.reload();
      await filter.click();
      await expect(page).toHaveURL(start + '#resultats');
      await expect(rows.locator('h3')).toHaveText(previous);
      await page.goto(en ? '/en/topics/pensions/' : '/themes/retraites/');
      await expect(filter).toHaveCount(0);
    },
  );

  test(base + ' · un retour invalide reste sur le thème', async ({ page }) => {
    await page.goto(charts + '?fromPage=9999999');
    await expect(page.locator('#topic-chart-filter')).toHaveAttribute(
      'href',
      base + '#resultats',
    );
  });

  test.describe(base + ' · Cartes Économie', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 800 },
    });

    test('le filtre et la langue suivent la pagination sans JavaScript', async ({
      page,
    }) => {
      await page.goto(base);
      await page.locator('#topic-chart-filter').press('Enter');
      await expect(page).toHaveURL(charts + '#resultats');
      // Wait for native fragment focus before moving it to the next link.
      await expect(page.locator('#resultats')).toBeFocused();
      const rows = page.locator('#resultats').locator(selector);
      await expect(rows.locator('a[data-economy]')).toHaveCount(pageSize);
      await page.getByRole('link', { name: next }).first().press('Enter');
      await expect(page).toHaveURL(pagePath(charts, 2) + '#resultats');
      await expect(page.locator('#resultats')).toBeFocused();
      const ids = await rows.evaluateAll((items) =>
        items.map((item) => item.id),
      );
      const other = en
        ? '/themes/fiscalite/avec-graphique/'
        : '/en/topics/budget/with-charts/';
      await page.locator('.masthead-languages .language-switch').press('Enter');
      await expect(page).toHaveURL(pagePath(other, 2));
      expect(
        await page
          .locator('#resultats article[id]')
          .evaluateAll((items) => items.map((item) => item.id)),
      ).toEqual(ids);
      await page.locator('#topic-chart-filter').press('Enter');
      await expect(page).toHaveURL(
        (en ? '/themes/fiscalite/' : '/en/topics/budget/') + '#resultats',
      );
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

    test('la déclaration datée reste distincte de l’objectif dans le thème et le catalogue', async ({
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
      const preview = page.locator(
        'a[data-economy="speech"][href="' + record(id) + '"]',
      );
      await expect(preview).toBeVisible();
      await expect(preview.locator('.figure b')).toHaveText(
        en ? ['43.6%', '48%'] : ['43,6 %', '48 %'],
      );
    });
  });
}
