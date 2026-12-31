import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import measures from '../../src/data/measures.json' with { type: 'json' };
import engagements from '../../src/data/engagements.json' with { type: 'json' };
import { pagePath, pageSize } from '../../src/lib/pagination';

function illustrated() {
  const positions = readFileSync('dist/mesures/index.html', 'utf8')
    .match(/data-chart-positions="([\d ]+)"/)![1]
    .split(' ');
  const records = positions.map((i) => measures[Number(i)]);
  const dossiers = engagements.filter(
    (row) =>
      row.scope !== 'archive' &&
      records.some(
        (m) => m.parentId === row.id && m.candidate === row.candidate,
      ),
  );
  return { dossiers, records };
}

for (const en of [false, true]) {
  const base = en ? '/en/policy-dossiers/' : '/engagements/';
  const charts = base + (en ? 'with-charts/' : 'avec-graphique/');
  const label = en ? 'With charts' : 'Avec graphique';

  test(
    base +
      ' · un résultat par dossier, un lien par graphique et retour à la page initiale',
    async ({ page }) => {
      const { dossiers, records } = illustrated();
      await page.setViewportSize({ width: 320, height: 820 });
      const start = pagePath(base, 6) + '#resultats';
      await page.goto(start);
      const results = page.locator('#resultats');
      await expect(results).toBeFocused();
      const filter = page.locator('#dossier-chart-filter');
      await expect(filter).toHaveAccessibleName(label + ' ' + dossiers.length);
      await filter.press('Enter');
      await expect(page).toHaveURL(charts + '?fromPage=6#resultats');
      await expect(page.locator('meta[name=robots]')).toHaveAttribute(
        'content',
        /noindex/,
      );
      await expect(filter).toHaveAccessibleName(
        new RegExp(en ? 'Remove filter' : 'Retirer le filtre'),
      );
      await expect(results).toHaveAttribute(
        'data-total',
        String(dossiers.length),
      );
      const links: string[] = [];
      for (let i = 0; i < dossiers.length; i += pageSize) {
        if (i)
          await results
            .getByRole('link', {
              name: en ? 'Next page' : 'Page suivante',
              exact: true,
            })
            .first()
            .press('Enter');
        await expect(page).toHaveURL(
          pagePath(charts, 1 + i / pageSize) + '?fromPage=6#resultats',
        );
        await expect(results).toBeFocused();
        const cards = results.locator('.engagement-card:visible');
        const expected = dossiers
          .slice(i, i + pageSize)
          .map((row) => base + row.id + '/');
        await expect(cards).toHaveCount(expected.length);
        expect(
          await cards
            .locator('h3 a')
            .evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href'))),
        ).toEqual(expected);
        links.push(
          ...(await cards
            .locator('.dossier-charts a')
            .evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')!))),
        );
        await expect(
          page.locator('.archive-folder .dossier-charts'),
        ).toHaveCount(0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      expect(links.sort()).toEqual(
        records
          .map((m) => base + m.parentId + '/#' + m.id + '-v' + m.revision)
          .sort(),
      );
      await page.reload();
      await filter.press('Enter');
      await expect(page).toHaveURL(start);
    },
  );

  test.describe(base + ' · sans JavaScript', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 820 },
    });
    test('ouvrir directement la seconde mesure illustrée depuis les décryptages', async ({
      page,
    }) => {
      await page.goto(en ? '/en/explainers/' : '/dossiers/');
      await page.locator('.dossier-access .chart-filter').click();
      await expect(page).toHaveURL(charts + '#resultats');
      const card = page
        .locator('#resultats .engagement-card')
        .filter({ has: page.locator('.dossier-charts a:nth-child(2)') })
        .first();
      const link = card.locator('.dossier-charts a').nth(1);
      await expect(link).toHaveAccessibleName(
        en ? /^Chart 2 · .+/ : /^Graphique 2 · .+/,
      );
      const href = (await link.getAttribute('href'))!;
      await link.click();
      await expect(page).toHaveURL(href);
      const id = href.split('#')[1];
      await expect(page.locator('#' + id + ' a[data-economy]')).toHaveAttribute(
        'href',
        (en ? '/en/records/' : '/mesures/') +
          id.replace(/-v\d+$/, '') +
          (en ? '/#economic-context' : '/#repere-economique'),
      );
    });
  });
}

test('recherche dans les dossiers illustrés, filtre amovible même sans résultat', async ({
  page,
}) => {
  const corpus: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/api/corpus.json')) corpus.push(req.url());
  });
  await page.goto('/engagements/');
  const search = page.locator('#engagement-list-filters input');
  const filter = page.locator('#dossier-chart-filter');
  await search.fill('Zemmour');
  await expect(filter.locator('span')).toHaveText('1');
  await filter.click();
  await expect(page).toHaveURL('/engagements/avec-graphique/#q=Zemmour');
  await expect(search).toHaveValue('Zemmour');
  await expect(page.locator('#engagement-list .engagement-card')).toHaveCount(
    1,
  );
  await expect(page.locator('#engagement-list .dossier-charts a')).toHaveCount(
    2,
  );
  await search.fill('zzzaucunefiche');
  await expect(filter.locator('span')).toHaveText('0');
  await expect(page.locator('#engagement-list .empty-results')).toBeVisible();
  await filter.click();
  await expect(page).toHaveURL('/engagements/#q=zzzaucunefiche');
  await expect(filter).toBeHidden();
  await search.fill('');
  await expect(filter.locator('span')).toHaveText(
    String(illustrated().dossiers.length),
  );
  expect(corpus).toEqual([]);
});
