import { testOrigin } from './origin';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pageSize } from '../../src/lib/pagination';
import measures from '../../src/data/measures.json' with { type: 'json' };
import candidates from '../../src/data/candidates.json' with { type: 'json' };
import sources from '../../src/data/sources.json' with { type: 'json' };
const current = measures.filter((m) => m.scope !== 'archive');
const pager = '[data-pager]';
test('le catalogue statique se parcourt sans JavaScript, y compris sa dernière page', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL: testOrigin,
  });
  const page = await context.newPage();
  for (const [path, selector] of [
    ['/mesures/', '#measure-results article'],
    ['/sources/', '#sources-list article'],
    ['/engagements/', '#engagement-list article'],
    ['/recherche/', ':is(#search-results, #search-fallback) article'],
    ['/themes/fiscalite/', '.measure-list article'],
  ]) {
    await page.goto(path);
    const results = page.locator(selector);
    await expect(results).toHaveCount(pageSize);
    const firstTitle = await results.first().innerText();
    await page
      .locator(pager)
      .first()
      .getByRole('link', { name: 'Page suivante' })
      .click();
    await expect(page).toHaveURL(new RegExp(path + 'page/2/#resultats$'));
    await expect(results).toHaveCount(pageSize);
    expect(await results.first().innerText()).not.toBe(firstTitle);
  }
  const lastPage = Math.ceil(current.length / pageSize);
  await page.goto('/mesures/page/' + lastPage + '/');
  await expect(page.locator('#measure-results article')).toHaveCount(
    current.length - (lastPage - 1) * pageSize,
  );
  await expect(page.locator('#measure-results article').last()).toContainText(
    current.at(-1)!.title,
  );
  await expect(
    page.locator(pager).first().getByRole('link', { name: 'Page suivante' }),
  ).toHaveCount(0);
  await context.close();
});
test('les filtres changent de page, reviennent au premier résultat et se restaurent avec Retour', async ({
  page,
}) => {
  const philippe = current.filter((m) => m.candidate === 'philippe');
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/mesures/#candidate=philippe&page=2');
  await expect(page.locator('#measure-results article').first()).toContainText(
    philippe[pageSize].title,
  );
  const next = page
    .locator(pager)
    .first()
    .getByRole('link', { name: 'Page suivante' });
  await next.click();
  await expect(page).toHaveURL(/candidate=philippe&page=3/);
  await page.reload();
  await expect(page.locator('#measure-results article').first()).toContainText(
    philippe[pageSize * 2].title,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page
    .locator('#measure-filters [name=candidate]')
    .selectOption('lassalle');
  await expect(page).toHaveURL(/#candidate=lassalle$/);
  await expect(page.locator('#measure-results article')).toHaveCount(
    current.filter((m) => m.candidate === 'lassalle').length,
  );
  await expect(page.locator(pager).first()).toBeHidden();
  await page.goBack();
  await expect(page.locator('#measure-results article').first()).toContainText(
    philippe[pageSize * 2].title,
  );
  await page.goto('/mesures/#candidate=lassalle&page=9999');
  await expect(page).toHaveURL(/#candidate=lassalle$/);
  await page.locator('#measure-filters input[name=q]').fill('zzzaucunefiche');
  await expect(page.locator('#resultats')).toHaveAttribute(
    'data-catalogue-state',
    'empty',
  );
  await expect(page.locator('#measure-count')).toHaveText('Aucun résultat');
  await expect(page.locator(pager).first()).toBeHidden();
});
test('les candidatures distinguent les fiches récentes et les archives', async ({
  page,
}) => {
  const withPersonalMaterial = new Set(
    current.filter((m) => m.scope !== 'parti').map((m) => m.candidate),
  );
  const withoutPersonalMaterial = candidates.filter(
    (candidate) => !withPersonalMaterial.has(candidate.id),
  );
  expect(withoutPersonalMaterial.map(({ id }) => id)).toEqual(['henin']);
  for (const candidate of withoutPersonalMaterial) {
    const source = sources.find(({ id }) => id === candidate.statusSource)!;
    await page.goto(`/candidats/${candidate.id}/`);
    await expect(
      page.getByRole('heading', { name: candidate.name, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'Aucune proposition récente documentée pour cette candidature.',
      ),
    ).toBeVisible();
    await expect(
      page
        .locator('#source-du-statut')
        .getByRole('link', { name: source.title }),
    ).toHaveAttribute('href', source.url);
    await page.goto(`/en/candidates/${candidate.id}/`);
    await expect(
      page.getByRole('heading', { name: candidate.name, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        'No current policies or positions are documented in the corpus for this candidate.',
      ),
    ).toBeVisible();
    await expect(
      page
        .locator('section')
        .filter({ has: page.locator('#candidacy-status') })
        .locator('a')
        .first(),
    ).toHaveAttribute('href', source.url);
  }
  await page.goto('/candidats/fauvergue/');
  await expect(
    page.getByRole('heading', { name: 'Jean-Michel Fauvergue' }),
  ).toBeVisible();
  await expect(
    page.locator('#source-du-statut').getByRole('link', { name: /^Europe 1/ }),
  ).toHaveAttribute('href', 'https://www.dailymotion.com/video/x9so37a');
  const fauvergueMeasure = 'fauvergue-immigration-travail-et-talents';
  await expect(
    page.locator(`#theme-immigration a[href="/mesures/${fauvergueMeasure}/"]`),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Relecture du programme' }),
  ).toBeVisible();
  for (const id of [
    'lassalle',
    'durif',
    'billetdoux',
    'riner',
    'tonin',
    'fauvergue',
  ]) {
    const records = current.filter((m) => m.candidate === id);
    await page.goto('/mesures/#candidate=' + id);
    await expect(page.locator('#measure-count')).toHaveText(
      records.length + ' résultats',
    );
    await expect(page.locator('#measure-results h3 a').first()).toHaveAttribute(
      'href',
      '/mesures/' + records[0].id + '/',
    );
    await expect(
      page.locator('#measure-results article .tag.archive'),
    ).toHaveCount(0);
  }
  await page.goto('/mesures/#candidate=lassalle&archives=1');
  const historical = measures.filter(
    (m) => m.candidate === 'lassalle' && m.scope === 'archive',
  );
  expect(historical.length).toBeGreaterThan(0);
  const total = measures.filter((m) => m.candidate === 'lassalle').length;
  await expect(page.locator('#measure-count')).toHaveText(total + ' résultats');
  const displayed: string[] = [];
  for (let n = 1; n <= Math.ceil(total / pageSize); n++) {
    if (n > 1) {
      await page
        .locator(pager)
        .first()
        .getByRole('link', { name: 'Page suivante' })
        .click();
      await expect(page).toHaveURL(new RegExp('page=' + n));
    }
    const links = page
      .locator('#measure-results article')
      .filter({ has: page.locator('.tag.archive') })
      .locator('h3 a');
    displayed.push(
      ...(await links.evaluateAll((nodes) =>
        nodes.map((n) => n.getAttribute('href')!),
      )),
    );
  }
  expect(displayed.sort()).toEqual(
    historical.map((m) => `/mesures/${m.id}/`).sort(),
  );
  await page.goto('/mesures/lassalle-smic-conjoint-elevage/#sources');
  await expect(
    page.locator('.precise-sources a[href*="pleinchamp.com"]'),
  ).toBeVisible();
});
test('les quatre nouveaux programmes et leurs références figurent dans les comparateurs bilingues', async ({
  page,
}) => {
  const comparisons = [
    {
      theme: 'fiscalite',
      topic: 'budget',
      first: 'baramoto',
      second: 'dupuy',
      policies: [
        [
          'baramoto-droits-succession',
          'Abolish inheritance tax',
          'https://baramoto2027.fr/#programme',
        ],
        [
          'dupuy-regle-or-fonctionnement',
          'Ban an operating deficit in the state budget',
          'https://repop2027.fr/documents/programme-repop2027.pdf#page=11',
        ],
      ],
    },
    {
      theme: 'retraites',
      topic: 'pensions',
      first: 'biaut',
      second: 'tranchant',
      policies: [
        [
          'biaut-t13-p853',
          'Introduce a three-tier points pension for rights earned from 2031',
          'https://unnouvelespoir.fr/programme/t13-retraites-et-penibilite',
        ],
        [
          'tranchant-retraite-42-ans',
          'Allow retirement after 42 years of contributions',
          'https://tranchant2027.fr/programme/#chapitre-6',
        ],
      ],
    },
  ];
  const recordPage = await page.context().newPage();
  for (const { theme, topic, first, second, policies } of comparisons) {
    await page.goto(
      `/comparer/?theme=${theme}&c=${first},${second}&archives=0`,
    );
    for (const [id, , source] of policies) {
      const path = `/mesures/${id}/`;
      const card = page.locator('.comparison-card .measure-row').filter({
        has: page.locator(`h4 a[href="${path}"]`),
      });
      await expect(card).toBeVisible();
      await expect(
        card.getByRole('link', { name: '1 source' }),
      ).toHaveAttribute('href', path + '#sources');
      await recordPage.goto(path + '#sources');
      await expect(
        recordPage.locator(`.precise-sources a[href="${source}"]`),
      ).toBeVisible();
    }
    await page.goto(
      `/en/compare/?topic=${topic}&left=${first}&right=${second}`,
    );
    for (const [index, [id, title, source]] of policies.entries()) {
      const panel = page.locator('[data-compare-panel]').nth(index);
      const candidate = candidates.find(
        ({ id }) => id === [first, second][index],
      )!;
      await expect(
        panel.getByRole('link', { name: candidate.name, exact: true }),
      ).toBeVisible();
      await panel.getByRole('link', { name: 'Show more policies' }).click();
      const card = panel.locator('article').filter({
        has: page.getByRole('heading', { name: title, exact: true }),
      });
      await expect(
        card.getByRole('heading', { name: title, exact: true }),
      ).toHaveAttribute('lang', 'en');
      await expect(card.locator(`a[href="/en/records/${id}/"]`)).toBeVisible();
      await expect(card.locator(`details a[href="${source}"]`)).toHaveCount(1);
    }
  }
  await recordPage.close();
});
test('l’export porte sur tous les résultats de la recherche même depuis la deuxième page', async ({
  page,
}) => {
  await page.goto('/recherche/#type=mesure&page=2');
  await expect(page.locator('#search-count')).toHaveText(
    current.length + ' résultats',
  );
  await expect(page.locator('#search-results article')).toHaveCount(pageSize);
  const downloaded = page.waitForEvent('download');
  await page.locator('#export-json').click();
  const data = JSON.parse(
    await readFile((await (await downloaded).path())!, 'utf8'),
  );
  expect(data.map((x: { url: string }) => x.url)).toEqual(
    current.map((m) => '/mesures/' + m.id + '/'),
  );
});
test('la pagination de recherche reste utilisable à 320 px avec le texte doublé', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/recherche/page/2/');
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  const next = page
    .locator(pager)
    .last()
    .getByRole('link', { name: 'Page suivante' });
  await expect(next).toBeVisible();
  expect(await page.locator('html').evaluate((node) => node.scrollWidth)).toBe(
    320,
  );
  await next.press('Enter');
  await expect(page).toHaveURL(/\/recherche\/page\/3\/#resultats$/);
});
test('un index indisponible laisse une pagination HTML fonctionnelle', async ({
  page,
}) => {
  await page.route('**/data/filtres/*.json', (route) => route.abort());
  await page.goto('/mesures/#candidate=lassalle');
  const catalogue = page.locator('#resultats');
  await expect(catalogue).toHaveAttribute('data-catalogue-state', 'error');
  await expect(page.locator('#measure-count')).toContainText(
    'Le catalogue non filtré reste consultable',
  );
  await expect(page.locator('#measure-results article')).toHaveCount(pageSize);
  await page
    .locator(pager)
    .first()
    .getByRole('link', { name: 'Page suivante' })
    .click();
  await expect(page).toHaveURL(/\/mesures\/page\/2\/#resultats$/);
  await expect(page.locator('#measure-results article').first()).toContainText(
    current[pageSize].title,
  );
  await page
    .locator('#measure-filters [name=candidate]')
    .selectOption('lassalle');
  await expect(catalogue).toHaveAttribute('data-catalogue-state', 'error');
  await page.unroute('**/data/filtres/*.json');
  await page.getByRole('button', { name: 'Filtrer', exact: true }).click();
  await expect(page.locator('#measure-count')).toHaveText(
    current.filter((m) => m.candidate === 'lassalle').length + ' résultats',
  );
  await expect(catalogue).toHaveAttribute('data-catalogue-state', 'results');
});

test('un repère de veille ouvre sa source, même au-delà des douze premières fiches', async ({
  page,
}) => {
  await page.goto('/veille/');
  const cells = page.locator('[data-watch-cell]');
  const last = await cells.last().getAttribute('href');
  expect(last).toMatch(/^#watch-/);
  const finalPage = Math.ceil((await cells.count()) / pageSize);
  await page
    .getByRole('navigation', { name: 'Pages des sources de veille' })
    .first()
    .getByRole('link', { name: 'Page ' + finalPage, exact: true })
    .click();
  await page.locator('#watch-map summary').click();
  await cells.last().click();
  await expect(page.locator(last!)).toBeVisible();
  await expect(page.locator(last!)).toBeInViewport();
  await expect(page.locator('[data-pager]').first()).toContainText('sur');
  await page.goto('/veille/' + last);
  await expect(page.locator(last!)).toBeVisible();
});

test('Mon suivi rend les thèmes accessibles et pagine huit candidats à la fois', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto('/suivi/');
  const rows = page.locator('[data-follow-candidate]:visible');
  const results = page.locator('#follow-candidate-pages');
  await expect(rows).toHaveCount(8);
  const first = await rows.first().textContent();
  await results.getByRole('button', { name: 'Page suivante' }).press('Enter');
  await expect(results).toBeFocused();
  await expect(results.locator('[aria-current=page]')).toHaveText('2');
  await expect(rows.first()).not.toHaveText(first!);

  await page.getByLabel('Rechercher un candidat').fill('edouard philippe');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Édouard Philippe');
  await expect(results.locator('[data-pager]')).toBeHidden();
  await page
    .getByRole('navigation', { name: 'Dans Mon suivi' })
    .getByRole('link', { name: 'Thèmes' })
    .press('Enter');
  await expect(page).toHaveURL(/#themes-suivis$/);
  await expect(
    page.getByRole('heading', { name: 'Thèmes', exact: true }),
  ).toBeInViewport();
});

test('les observations économiques conservent la page et filtrent les années sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 840 });
  for (const [path, summary, next, yearField] of [
    [
      '/economie/inflation/',
      'Toutes les observations',
      'Page suivante',
      'Année',
    ],
    ['/en/economy/inflation/', 'All observations', 'Next page', 'Year'],
  ]) {
    await page.goto(path);
    const table = page.locator('#observations');
    await table.locator('summary').filter({ hasText: summary }).press('Enter');
    const rows = table.locator('tbody tr:visible');
    await expect(rows).toHaveCount(pageSize);
    await table.getByRole('link', { name: next }).press('Enter');
    await expect(page).toHaveURL(/\?page=2#observations$/);
    await page.reload();
    await expect(table.locator('[aria-current=page]')).toHaveText('2');
    await table.getByLabel(yearField, { exact: true }).selectOption('2025');
    await expect(page).toHaveURL(/\?annee=2025$/);
    await expect(rows).toHaveCount(12);
    await expect(rows.filter({ hasText: '2025' })).toHaveCount(12);
    await expect(table.locator('[data-pager]')).toBeHidden();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  }
});

test('les pictogrammes partagés gardent leur tracé sous la CSP de la page', async ({
  page,
}) => {
  const messages: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') messages.push(m.text());
  });
  await page.goto('/themes/fiscalite/');
  const drawing = page.locator('.feature-emblem .icon.i-fiscalite');
  await expect(drawing).toBeVisible();
  const mask = await drawing.evaluate((el) => {
    const css = getComputedStyle(el);
    return {
      image: css.maskImage,
      position: css.getPropertyValue('--icon-y'),
      width: el.getBoundingClientRect().width,
    };
  });
  expect(mask.image).toMatch(/pictos-menu\/[a-f0-9]+\.svg/);
  expect(mask.position).toMatch(/%/);
  expect(mask.width).toBeGreaterThan(0);
  expect(
    messages.filter((m) => m.toLowerCase().includes('content security')),
  ).toEqual([]);
});

test('la recherche par année trouve la profession de foi et ses archives quand seul le millésime est connu', async ({
  page,
}) => {
  await page.goto(
    '/recherche/#candidate=lassalle&type=mesure&year=2022&archives=1',
  );
  const archive = measures.filter(
    (m) => m.scope === 'archive' && m.candidate === 'lassalle',
  );
  await expect(page.locator('#search-count')).toHaveText(
    archive.length + ' résultats',
  );
  await expect(page.locator('#search-results article')).toHaveCount(
    Math.min(pageSize, archive.length),
  );
  if (archive.length > pageSize) {
    await page
      .locator(pager)
      .first()
      .getByRole('link', { name: 'Page suivante' })
      .click();
    await expect(page.locator('#search-results article')).toHaveCount(
      Math.min(pageSize, archive.length - pageSize),
    );
  }
});

test('la position de Fauvergue sur l’immigration de travail se retrouve avec sa source', async ({
  page,
}) => {
  const id = 'fauvergue-immigration-travail-et-talents';
  const path = `/mesures/${id}/`;
  const filters = new URLSearchParams({
    q: 'immigration de travail',
    candidate: 'fauvergue',
    type: 'mesure',
  });
  await page.goto('/recherche/#' + filters);
  await expect(page.locator(`#search-results a[href="${path}"]`)).toBeVisible();
  await page.goto(
    '/comparer/#comparaison?question=immigration-travail&c=fauvergue,attal',
  );
  const card = page.locator('#comparaison-fauvergue');
  await expect(card).toContainText('Jean-Michel Fauvergue');
  await expect(card.locator(`a[href^="${path}"]`).first()).toBeVisible();
  await page.goto(path + '#sources');
  const sources = page.locator('[aria-labelledby="sources"]');
  await expect(
    sources.locator('a[href="https://www.dailymotion.com/video/x9so37a"]'),
  ).toBeVisible();
  await expect(sources).toContainText('17:32–17:42');
});

test('la relecture du programme Mourguy et les deux bases de calcul des pensions sont accessibles', async ({
  page,
}) => {
  await page.goto('/candidats/mourguy/');
  const review = page
    .locator('.programme-reading details')
    .filter({ hasText: 'Les 40 points du programme' });
  await expect(review.locator('summary')).toContainText('40 relues');
  await review.locator('summary').click();
  await expect(review).toContainText('24 derniers mois');
  await page.goto(
    '/comparer/#comparaison?question=retraites-organisation-regimes-solidarite&c=mourguy,attal',
  );
  const card = page.locator('#comparaison-mourguy');
  await expect(card).toContainText('24 derniers mois');
  await expect(card).toContainText('dix dernières années');
  await page.goto(
    '/mesures/mourguy-udg-unifier-calcul-pensions-vingt-quatre-derniers-mois/#sources',
  );
  const sources = page.locator('[aria-labelledby="sources"]');
  await expect(
    sources.getByRole('link', { name: /Protection sociale/ }),
  ).toBeVisible();
  await expect(
    sources.getByRole('link', { name: /Pourquoi je suis candidat/ }),
  ).toBeVisible();
});

test('la règle sur la dissimulation du visage reste un complément à la question sur le port du voile', async ({
  page,
}) => {
  await page.goto(
    '/comparer/#comparaison?question=institutions-voile-espace-public&c=fauvergue,platret',
  );
  const card = page.locator('#comparaison-fauvergue');
  await expect(card).toContainText('Compléments documentaires');
  await expect(card).toContainText(
    'la règle en vigueur sur la dissimulation du visage',
  );
  await expect(
    card.locator(
      'a[href^="/mesures/fauvergue-appliquer-interdiction-dissimuler-visage-espace-public/"]',
    ),
  ).toBeVisible();
});
