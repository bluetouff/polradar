import { test, expect } from '@playwright/test';

test('le comparatif montre les règles pour un départ en 2027 après une naissance en 1964', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    acceptDownloads: true,
    viewport: { width: 320, height: 850 },
  });
  const page = await context.newPage();
  await page.goto(new URL('/comparer/', baseURL).href);
  await page
    .getByRole('link', { name: /Ce qui changerait · Retraites/ })
    .click();
  await expect(page.locator('#retirement-depart + p')).toHaveText(
    'Âge légal et objectifs des programmes',
  );
  await expect(page.locator('.retirement-row-0').first()).toContainText(
    '64 ans',
  );
  const cohort = page.getByRole('link', { name: 'Janv. 1963 à mars 1965' });
  await cohort.focus();
  await expect(cohort).toBeFocused();
  await cohort.press('Enter');
  await expect(page).toHaveURL(/1963-mars-1965\/$/);
  await expect(page.locator('.retirement-row-0').first()).toContainText(
    '62 ans et 9 mois',
  );
  await expect(page.locator('.retirement-row-0').nth(1)).toContainText(
    '170 trimestres',
  );
  const threshold = page
    .getByRole('heading', { name: 'Le seuil d’avril 1965' })
    .locator('..');
  await expect(threshold).toContainText('170 trimestres');
  await expect(threshold).toContainText('171 trimestres');
  const pension = page.getByRole('region', {
    name: 'Ce que change l’âge choisi',
  });
  await expect(pension.locator('meter')).toHaveCount(3);
  await expect(pension.locator('meter').first()).toHaveAttribute(
    'value',
    '1548',
  );
  await expect(pension).toContainText('Barème cible prévu à partir de 2031');
  await expect(
    pension.getByRole('link', { name: 'Étude Insee du 24 novembre 2026' }),
  ).toHaveAttribute('href', 'https://www.insee.fr/fr/statistiques/9158612');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(321);
  const opening = page
    .getByRole('region', { name: 'Âge de départ', exact: true })
    .locator('.retirement-row')
    .filter({ hasText: 'Bruno Retailleau' });
  await expect(opening).toContainText('63 ans');
  await expect(opening).toContainText('Environ 14 % à 63 ans');
  const fullRate = page
    .getByRole('region', { name: 'Taux plein sans durée requise', exact: true })
    .locator('.retirement-row')
    .filter({ hasText: 'Bruno Retailleau' });
  await expect(fullRate).toContainText('65 ans');
  await expect(fullRate).toContainText('proratisation');
  const schedule = page
    .locator('.retirement-calendars > div')
    .filter({ hasText: 'Bruno Retailleau' });
  await expect(schedule).toContainText('Droit actuel pour les départs en 2027');
  await expect(schedule).toContainText(
    'Pleine application prévue à partir de 2031',
  );
  expect(
    await page
      .locator('figure.retirement-board')
      .evaluate((figure) => figure.scrollWidth <= figure.clientWidth),
  ).toBe(true);
  await expect(schedule.getByRole('link')).toHaveAttribute(
    'href',
    '/mesures/retailleau-retraites-1/#version-5',
  );
  const data = await page.request.get(
    new URL('/studio/donnees/retraites-1963-mars-1965.json', baseURL).href,
  );
  expect(data.ok()).toBe(true);
  const { columns, rows } = await data.json();
  const openingRow = rows.find(
    (row: unknown[]) =>
      row[1] === 'Âge de départ' && row[2] === 'Bruno Retailleau',
  );
  expect(openingRow[columns.indexOf('Nature de la valeur')]).toBe(
    'Objectif de programme',
  );
  expect(openingRow[columns.indexOf('Condition')]).toContain('Environ 14 %');
  expect(openingRow[columns.indexOf('Calendrier annoncé')]).toContain(
    'Droit actuel pour les départs en 2027',
  );
  const graphic = page.getByRole('link', { name: /Télécharger le graphique/ });
  const href = (await graphic.getAttribute('href'))!;
  const response = await page.request.get(new URL(href, baseURL).href);
  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('image/svg+xml');
  const svg = await response.text();
  expect(svg).toContain('62 ans et 9 mois');
  expect(svg).toContain('Droit actuel pour les départs en 2027');
  expect(svg).toContain('Édition du 2026-12-02 · droit vérifié le 2026-11-19');
  const download = page.waitForEvent('download');
  await graphic.click();
  expect((await download).suggestedFilename()).toBe(
    'polradar-retraites-1963-mars-1965-2026-12-02.svg',
  );
  await context.close();
});

test('la recherche communale est locale et ses liens conservent les deux tours', async ({
  page,
  baseURL,
}) => {
  const external: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) external.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/communes/');
  await expect(page.locator('#commune-name')).toHaveText('Paris');
  await expect(page.locator('#commune-vacancy')).toHaveText(/9,9\s%/);
  let input = page.getByRole('searchbox', {
    name: 'Nom de commune ou code Insee',
  });
  await expect(input).toHaveAttribute('placeholder', 'Ex. Paris');
  await input.fill('pointe a pitre');
  await page.getByRole('link', { name: /Pointe-à-Pitre.*97120/ }).click();
  await expect(page).toHaveURL(/#commune=97120$/);
  await expect(page.locator('#commune-name')).toHaveText('Pointe-à-Pitre');
  await expect(
    page
      .locator('[data-commune-round]')
      .nth(1)
      .locator('[data-candidate-votes]')
      .first(),
  ).toHaveText(/3\s?180 voix/);
  await page.reload();
  await expect(page.locator('#commune-name')).toHaveText('Pointe-à-Pitre');
  await page.getByText('Voir les 7 autres résultats').click();
  await expect(page.locator('[data-candidate-result]:visible')).toHaveCount(14);
  input = page.getByRole('searchbox');
  await input.fill('02078');
  await input.press('Enter');
  await expect(page.locator('#commune-name')).toHaveText('Besmé');
  await expect(page.locator('[data-no-expressed]').first()).toBeVisible();
  await expect(page.locator('[data-no-expressed]').nth(1)).toBeHidden();
  expect(external).toEqual([]);
  expect(errors).toEqual([]);
});

test('un fichier communal indisponible ne remplace pas le dernier résultat affiché', async ({
  page,
}) => {
  await page.route('**/data/communes/2022/28.json', (route) =>
    route.fulfill({ status: 503, body: 'Unavailable' }),
  );
  await page.goto('/communes/#commune=28085');
  await expect(page.locator('#commune-status')).toHaveText(
    'Les résultats de cette commune sont momentanément indisponibles.',
  );
  await expect(page.locator('#commune-name')).toHaveText('Paris');
  await expect(page.locator('#commune-permalink')).toHaveAttribute(
    'href',
    '#commune=75056',
  );
});

test('les deux vues tiennent sur un écran étroit', async ({ page }) => {
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    for (const route of [
      '/comparer/retraites/1961-septembre/',
      '/communes/#commune=01187',
    ]) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      if (route.startsWith('/communes/'))
        await expect(
          page.locator('#commune-context-unavailable'),
        ).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth,
        ),
        `${route} · ${width}px`,
      ).toBe(false);
    }
  }
});

test('les dossiers numériques s’explorent sur mobile et renvoient à leurs sources', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 850 });
  await page.goto('/numerique/');
  await expect(
    page.getByRole('heading', { name: 'Propositions sur le numérique' }),
  ).toBeVisible();
  await expect(page.locator('.digital-topics a')).toHaveCount(5);
  await page.locator('.digital-topics a[data-topic="calcul-energie"]').click();
  await expect(page).toHaveURL(/\/numerique\/calcul-energie\/$/);
  await expect(
    page.locator('.digital-topics [aria-current="page"]'),
  ).toHaveCount(1);
  const pager = page
    .getByRole('navigation', { name: 'Pagination des résultats' })
    .first();
  await expect(pager).toBeVisible();
  const quantities = [
    {
      label: 'Capacité visée en 2030',
      values: ['1 GW'],
      programme:
        'https://www.avecretailleau.fr/projet/mesure/construire-nos-data-centers-souverains',
    },
    { label: 'Enveloppe annoncée pour 2027', values: [/700\sM€/] },
  ];
  const seen: string[] = [];
  for (;;) {
    for (const item of quantities) {
      const card = page
        .locator('.digital-card:visible')
        .filter({ hasText: item.label });
      if (!(await card.count())) continue;
      await expect(card.locator('dd')).toHaveText(item.values);
      if (item.programme) {
        await expect(
          card.getByRole('link', { name: 'Programme officiel ↗' }),
        ).toHaveAttribute('href', item.programme);
      }
      seen.push(item.label);
    }
    const next = pager.getByRole('link', { name: 'Page suivante' });
    if (!(await next.count())) break;
    await next.click();
  }
  expect(seen.sort()).toEqual(quantities.map((item) => item.label).sort());
  await page.goto('/mesures/ruffin-education-laboratoire-ia/');
  await expect(page.getByText(/candidature retirée le/).first()).toBeVisible();
  await expect(page.locator('.measure-number-grid strong')).toHaveText([
    '500 personnes',
    /1\s000\s000\s000\s+€\s*\/\s*an/,
  ]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
  ).toBe(false);
});
