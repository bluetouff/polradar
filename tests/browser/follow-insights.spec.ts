import { expect, test, type Page } from '@playwright/test';
import { pageSize } from '../../src/lib/pagination';

const deficit = 'philippe-fiscalite-1';
const spending = 'retailleau-trajectoire-depenses-2032';
const levies = 'herlin-prelevements-obligatoires';

async function follow(page: Page, candidates: string[], themes: string[] = []) {
  await page.addInitScript(
    (choices) => {
      localStorage.setItem('polradar.follow.v1', JSON.stringify(choices));
    },
    { candidates, themes },
  );
}

for (const en of [false, true]) {
  const base = en ? '/en/watchlist/' : '/suivi/';
  const record = (id: string) => (en ? '/en/records/' : '/mesures/') + id + '/';
  const context = (id: string) =>
    record(id) + (en ? '#economic-context' : '#repere-economique');
  const label = en ? /With charts/ : /Avec graphique/;
  const next = en ? 'Next page' : 'Page suivante';

  test.describe(base + ' · Cartes Économie', () => {
    test('le graphique suit la proposition et ouvre son contexte au clavier', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(base);
      await expect(page.locator('#follow-chart-filter')).toBeHidden();
      await page.locator('#follow-candidate-search').fill('philippe');
      await page.locator('[data-follow-id="philippe"]').click();
      const results = page.locator('#follow-results');
      const proposal = results.locator('article').filter({
        has: page.locator('h3 a[href="' + record(deficit) + '"]'),
      });
      const chart = proposal.locator(
        (en ? 'p' : '.measure-quantities') +
          ' + a[data-economy="perspectives"]',
      );
      await expect(chart).toHaveAttribute('href', context(deficit));
      await expect(results.locator('[data-economy]')).toHaveCount(1);
      await expect(chart.locator('.figure b')).toHaveText(
        en ? ['5.1%', '115.7%'] : ['5,1 %', '115,7 %'],
      );
      await expect(chart.locator('svg[role=img]')).toHaveCount(2);
      if (!en)
        await expect(
          proposal.locator('[data-economy] + .measure-links'),
        ).toHaveCount(1);
      expect(
        await chart.evaluate(
          (node) =>
            node.scrollWidth <= node.clientWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await chart.press('Enter');
      await expect(page).toHaveURL(
        (url) => url.pathname + url.hash === context(deficit),
      );
      await expect(page.locator('.economy-context')).toBeFocused();
    });

    test('le filtre retrouve les trois formats et restaure la page de départ', async ({
      page,
    }) => {
      await follow(page, ['philippe', 'herlin', 'retailleau']);
      await page.goto(base);
      const results = page.locator('#follow-results');
      const pages = page.locator('#follow-measure-pages');
      const filter = page.getByRole('checkbox', { name: label });
      await expect(filter).toHaveAccessibleName(
        en ? 'With charts 3' : 'Avec graphique 3',
      );
      await pages.getByRole('button', { name: next }).press('Enter');
      await expect(pages.locator('[aria-current=page]')).toHaveText('2');
      const titles = await results.locator('h3').allTextContents();
      await filter.press('Space');
      await expect(filter).toBeFocused();
      await expect(results.locator('article')).toHaveCount(3);
      await expect(
        results.locator('a[data-economy=perspectives]'),
      ).toHaveAttribute('href', context(deficit));
      const hundred = results.locator('a[data-economy=hundred]');
      await expect(hundred).toHaveAttribute('href', context(spending));
      await expect(hundred.locator('.figure b')).toHaveText(
        en ? ['€91.16', '€8.84'] : ['91,16 €', '8,84 €'],
      );
      const speech = results.locator('a[data-economy=speech]');
      await expect(speech).toHaveAttribute('href', context(levies));
      await expect(speech.locator('time')).toHaveCount(2);
      await filter.press('Space');
      await expect(pages.locator('[aria-current=page]')).toHaveText('2');
      await expect(results.locator('h3')).toHaveText(titles);
      await filter.check();
      await page.locator('#follow-clear').click();
      await expect(results.locator('article')).toHaveCount(0);
      await expect(page.locator('#follow-chart-filter')).toBeHidden();
    });

    test('suivre à la fois un thème et un candidat ne duplique pas les mesures', async ({
      page,
    }) => {
      await follow(page, ['philippe'], ['fiscalite']);
      await page.goto(base);
      const filter = page.getByRole('checkbox', { name: label });
      await filter.check();
      const results = page.locator('#follow-results');
      const links = results.locator('[data-economy]');
      await expect(links).toHaveCount(pageSize);
      const first = await links.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('href')),
      );
      await page
        .locator('#follow-measure-pages')
        .getByRole('button', { name: next })
        .click();
      const second = await links.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('href')),
      );
      const all = [...first, ...second];
      expect(new Set(all).size).toBe(all.length);
      expect(all).toContain(context(deficit));
      await page.locator('[data-follow-id="fiscalite"]').click();
      await expect(filter).not.toBeChecked();
      await expect(filter).toHaveAccessibleName(
        en ? 'With charts 1' : 'Avec graphique 1',
      );
      await expect(links).toHaveCount(1);
    });
  });
}

test('sans traduction vérifiée, le suivi anglais conserve le renvoi français sans carte', async ({
  page,
}) => {
  await follow(page, ['philippe']);
  await page.route('**/api/presentations-en.json', (route) => route.abort());
  await page.goto('/en/watchlist/');
  await expect(
    page.locator('#follow-results h3 a[href="/mesures/' + deficit + '/"]'),
  ).toHaveAttribute('lang', 'fr');
  await expect(page.locator('#follow-results [data-economy]')).toHaveCount(0);
  await expect(page.locator('#follow-chart-filter')).toBeHidden();
});
