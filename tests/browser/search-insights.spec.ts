import { expect, test } from '@playwright/test';
import { pagePath, pageSize } from '../../src/lib/pagination';

const deficit = 'philippe-fiscalite-1';
const spending = 'retailleau-trajectoire-depenses-2032';
const levies = 'herlin-prelevements-obligatoires';

for (const en of [false, true]) {
  const base = en ? '/en/search/' : '/recherche/';
  const record = (id: string) =>
    en ? '/en/records/' + id + '/' : '/mesures/' + id + '/';
  const fragment = en ? '#economic-context' : '#repere-economique';
  const list = en ? '[data-en-answer] .en-sources' : '#search-results';
  const row = en ? 'li' : '.advanced-result';

  test.describe(base + ' · Repères économiques', () => {
    test('le filtre compte toute la sélection et restaure la page précédente', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      const full: string[] = [];
      page.on('request', (request) => {
        if (request.url().endsWith('/api/recherche.json'))
          full.push(request.url());
      });
      await page.goto(base + '#type=mesure');
      const results = page.locator(list);
      const filter = page.getByRole('checkbox', {
        name: en ? /With charts/ : /Avec graphique/,
      });
      const total = await page
        .locator('template[data-economic-versions]')
        .evaluateAll(
          (nodes) =>
            nodes.flatMap((node) =>
              node.getAttribute('data-economic-versions')!.split(' '),
            ).length,
        );
      expect(total).toBeGreaterThan(pageSize);
      await expect(filter).toHaveAccessibleName(
        (en ? 'With charts ' : 'Avec graphique ') + total,
      );
      const next = en
        ? page.getByRole('button', { name: 'Next page' })
        : page
            .locator('#resultats [data-pager]')
            .first()
            .getByRole('link', { name: 'Page suivante' });
      const titles = results.locator(en ? 'h3' : 'h2');
      const first = await titles.first().innerText();
      await next.press('Enter');
      await expect(titles.first()).not.toHaveText(first);
      const previous = await titles.allTextContents();
      await filter.press('Space');
      const cards = results.locator('[data-economy]');
      await expect(cards).toHaveCount(pageSize);
      await expect(filter).toBeFocused();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      const links = () =>
        cards.evaluateAll((nodes) =>
          nodes.map((node) => node.getAttribute('href')),
        );
      const unique = new Set(await links());
      for (let start = pageSize; start < total; start += pageSize) {
        const firstLink = await cards.first().getAttribute('href');
        await next.press('Enter');
        await expect(cards.first()).not.toHaveAttribute('href', firstLink!);
        await expect(cards).toHaveCount(Math.min(pageSize, total - start));
        for (const link of await links()) unique.add(link);
      }
      expect(unique.size).toBe(total);
      for (const id of [spending, deficit, levies])
        expect(unique.has(record(id) + fragment)).toBe(true);
      await filter.press('Space');
      await expect(titles).toHaveText(previous);
      expect(full).toEqual([]);
    });

    test('le catalogue complet garde le même filtre sans décompression', async ({
      page,
    }) => {
      await page.addInitScript(() => {
        Object.defineProperty(window, 'DecompressionStream', {
          value: undefined,
        });
      });
      await page.goto(
        base +
          '#candidate=philippe&theme=fiscalite&type=mesure' +
          (en ? '' : '&q=déficit'),
      );
      const filter = page.locator('#search-chart-filter input');
      await expect(filter).toHaveAccessibleName(
        en ? 'With charts 1' : 'Avec graphique 1',
      );
      await filter.check();
      const results = page.locator(list);
      await expect(results.locator(row)).toHaveCount(1);
      await expect(results.locator('[data-economy]')).toHaveAttribute(
        'href',
        record(deficit) + fragment,
      );
    });

    test('les filtres et le retour à la liste conservent le bon graphique', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      await page.goto(base + '#candidate=philippe&theme=fiscalite&type=mesure');
      const results = page.locator(list);
      const card = results.locator('[data-economy="perspectives"]');
      await expect(card).toHaveAttribute('href', record(deficit) + fragment);
      await expect(card.locator('.figure b')).toHaveText(
        en ? ['5.1%', '115.7%'] : ['5,1 %', '115,7 %'],
      );
      await expect(card.locator('svg[role=img]')).toHaveCount(2);
      const parent = results.locator(row).filter({
        has: page.locator('[data-economy="perspectives"]'),
      });
      await expect(
        parent.locator('a[href="' + record(deficit) + '"]'),
      ).toHaveCount(1);
      expect(
        await card.evaluate(
          (node) =>
            node.clientWidth >= node.scrollWidth &&
            document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await card.press('Enter');
      await expect(page).toHaveURL(
        (url) => url.pathname + url.hash === record(deficit) + fragment,
      );
      await expect(page.locator('.economy-context')).toBeFocused();
      await page.goBack();
      await expect(card).toBeVisible();
      await page.goto(base + '#candidate=herlin&theme=fiscalite&type=mesure');
      const speech = results.locator('[data-economy="speech"]');
      await expect(speech).toHaveAttribute('href', record(levies) + fragment);
      await expect(speech.locator('time')).toHaveCount(2);
      await expect(card).toHaveCount(0);
    });

    test('la carte sur 100 euros suit la mesure et disparaît pour les autres types', async ({
      page,
    }) => {
      await page.goto(
        base + '#candidate=retailleau&theme=fiscalite&type=mesure',
      );
      const results = page.locator(list);
      const card = results.locator('[data-economy="hundred"]');
      await expect(card).toHaveAttribute('href', record(spending) + fragment);
      await expect(card.locator('.figure b')).toHaveText(
        en ? ['€91.16', '€8.84'] : ['91,16 €', '8,84 €'],
      );
      await expect(
        results
          .locator(row)
          .filter({ has: page.locator('[data-economy="hundred"]') }),
      ).toContainText('197');
      await page.goto(base + '#type=source');
      await expect(results.locator(row).first()).toBeVisible();
      await expect(results.locator('[data-economy]')).toHaveCount(0);
      await expect(page.locator('#search-chart-filter')).toBeHidden();
    });

    test('les passages répétés, archives et autres éditions ne dupliquent pas la carte', async ({
      page,
      request,
    }) => {
      const { sourceCommit } = await (await request.get('/build.json')).json();
      const entry = {
        id: deficit,
        versionId: deficit + '-v5',
        statut: 'campagne',
        titre: 'Déficit inférieur à 2,5 % en fin de quinquennat',
        url: '/mesures/' + deficit + '/#version-5',
      };
      let edition = sourceCommit;
      await page.route('**/api/v1/reponse', (route) =>
        route.fulfill({
          json: {
            revisionDuSite: edition,
            donnees: {
              etat: 'documente',
              intention: 'recherche',
              presentation: {
                language: 'en',
                items: [
                  {
                    id: deficit,
                    versionId: entry.versionId,
                    title:
                      'Bring the public deficit below 2.5% of GDP by the end of the term',
                  },
                ],
              },
              resultats: [
                {
                  ...entry,
                  versionId: deficit + '-v4',
                  url: entry.url.replace('-5', '-4'),
                },
                { ...entry, statut: 'archive' },
                { ...entry, url: '/mesures/' + levies + '/#version-1' },
                entry,
                { ...entry, id: 'mesure-' + deficit },
              ],
            },
          },
        }),
      );
      await page.goto(base);
      const query = page.locator(en ? '#en-question' : '#search-query');
      const run = page.locator(en ? '.en-question-submit' : '#search-passages');
      if (!en) await page.locator('#search-options summary').click();
      await query.fill('déficit');
      await run.click();
      const answers = page.locator(
        en ? '.en-answer-document' : '.answer-result',
      );
      await expect(answers).toHaveCount(5);
      await expect(answers.locator('[data-economy]')).toHaveCount(1);
      await expect(answers.nth(3).locator('[data-economy]')).toHaveAttribute(
        'href',
        record(deficit) + fragment,
      );
      const filter = page.locator('#answer-chart-filter input');
      await expect(filter).toHaveAccessibleName(
        en ? 'With charts 1 On this page' : 'Avec graphique 1 Sur cette page',
      );
      await filter.press('Space');
      await expect(answers.filter({ visible: true })).toHaveCount(1);
      await expect(answers.nth(3)).toBeVisible();
      await filter.press('Space');
      await expect(answers.filter({ visible: true })).toHaveCount(5);
      edition = (sourceCommit[0] === 'a' ? 'b' : 'a').repeat(40);
      await query.fill('déficit public');
      await run.click();
      await expect(answers).toHaveCount(5);
      await expect(answers.locator('[data-economy]')).toHaveCount(0);
      await expect(filter).toHaveCount(0);
    });
  });
}

test('les mots-clés filtrent aussi les graphiques hors de la première page', async ({
  page,
}) => {
  await page.goto('/recherche/#q=déficit');
  const results = page.locator('#search-results .advanced-result');
  const filter = page.locator('#search-chart-filter input');
  await expect(filter).toBeVisible();
  const total = Number(
    await page.locator('#search-chart-filter span').innerText(),
  );
  expect(total).toBeGreaterThan(0);
  await filter.check();
  await expect(results).toHaveCount(Math.min(pageSize, total));
  await expect(results.locator('[data-economy]')).toHaveCount(
    Math.min(pageSize, total),
  );
  await page.locator('#search-query').fill('zzzzzzzzzzzz');
  await expect(page.locator('#search-count')).toHaveText('Aucun résultat');
  await expect(filter).not.toBeChecked();
  await expect(filter).toBeHidden();
});

test('la recherche par mots-clés conserve le contexte après le chiffre', async ({
  page,
}) => {
  await page.goto(
    '/recherche/#q=contre-budget+déficit&candidate=melenchon&theme=fiscalite&type=mesure',
  );
  const proposal = page.locator('#search-results .advanced-result').filter({
    has: page.locator('[data-economy="perspectives"]'),
  });
  const filter = page.locator('#search-chart-filter input');
  await filter.check();
  await expect(
    page.locator('#search-results .advanced-result:not(:has([data-economy]))'),
  ).toHaveCount(0);
  await expect(proposal).toContainText(
    'Les investissements du pôle bancaire sont présentés séparément.',
  );
});

test.describe('catalogue français sans JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('la page statique conserve la carte de la mesure et son lien', async ({
    page,
    request,
  }) => {
    const index: { id: string; scope: string }[] = await (
      await request.get('/api/recherche.json')
    ).json();
    const position = index
      .filter((e) => e.scope !== 'archive')
      .findIndex((e) => e.id === 'mesure-' + deficit);
    expect(position).toBeGreaterThanOrEqual(0);
    await page.goto(
      pagePath('/recherche/', Math.floor(position / pageSize) + 1),
    );
    await expect(
      page.locator('.advanced-result > [data-economy="perspectives"]'),
    ).toHaveAttribute('href', '/mesures/' + deficit + '/#repere-economique');
  });
});
