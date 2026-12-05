import { expect, test } from '@playwright/test';

test('Le Radar est accessible de l’accueil, sans exécuter JavaScript', async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 900 },
  });
  await page.goto('/');
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Le Radar', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Le Radar', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', {
      name: 'Variations et dispersion des sondages',
    }),
  ).toBeVisible();
  await page.locator('#series summary').first().click();
  await expect(
    page
      .getByRole('heading', { name: 'Variation à périmètre constant' })
      .first(),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Données et preuves (JSON)' }),
  ).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await page.close();
});

test('Les filtres natifs gardent une adresse locale, les sources et les exports', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const thirdParties: string[] = [];
  page.on('request', (request) => {
    if (
      page.url().startsWith('http') &&
      !request.isNavigationRequest() &&
      new URL(request.url()).origin !== new URL(page.url()).origin &&
      request.url().startsWith('http')
    )
      thirdParties.push(request.url());
  });
  await page.goto('/radar/');
  const scenario = page.getByLabel('Personne et configuration');
  await expect(scenario).toBeVisible();
  await scenario.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(scenario).toBeFocused();
  await scenario.selectOption({ index: 1 });
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#serie-/);
  const target = new URL(page.url()).hash;
  await expect(page.locator(target)).toHaveAttribute('open', '');
  await page.locator(target).locator('.radar-evidence > summary').click();
  await expect(
    page
      .locator(target)
      .getByRole('link', { name: /Résultats, page/ })
      .first(),
  ).toBeVisible();
  await page.reload();
  await expect(page.locator(target)).toHaveAttribute('open', '');
  const media = page.getByLabel('Média du relevé mensuel');
  await expect(media).toBeVisible();
  await media.selectOption({ label: 'France 2' });
  await expect(
    page.getByRole('region', { name: 'Chronologie mensuelle · France 2' }),
  ).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Chronologie mensuelle · BFMTV' }),
  ).toHaveCount(0);
  expect(thirdParties).toEqual([]);

  const response = await request.get('/api/radar/v1.json');
  expect(response.ok()).toBe(true);
  const data = await response.json();
  const counts = new Map<string, number>();
  const series: { id: string; title: string }[] = data.series;
  for (const { title } of series)
    counts.set(title, (counts.get(title) ?? 0) + 1);
  const choices = await scenario
    .locator('option')
    .evaluateAll((options) =>
      Object.fromEntries(
        options.map((option) => [
          (option as HTMLOptionElement).value,
          option.textContent,
        ]),
      ),
    );
  for (const { id, title } of series)
    if ((counts.get(title) ?? 0) > 1)
      expect(choices[id]).toContain('notice p.');
  expect(series.some(({ id }) => '#' + id === target)).toBe(true);
  expect(data.sourceCommit).toHaveLength(40);
  expect(data.methodVersion).toBe('radar-v1');
  const csv = await request.get('/api/radar/sondages-csv.txt');
  expect(csv.ok()).toBe(true);
  expect(await csv.text()).toContain(data.sourceCommit);
  const release = await (await request.get('/build.json')).json();
  expect(data.sourceCommit).toBe(release.sourceCommit);
});

test('Les hypothèses gardent leurs preuves, les archives leur disponibilité', async ({
  page,
  request,
}) => {
  await page.goto('/sondages/comparer/');
  const selector = page.getByLabel('Enquête et paire de scénarios');
  await expect(selector).toBeVisible();
  const data = await (await request.get('/api/radar/v1.json')).json();
  const pair = data.pairs.find(
    (row: { aId: string; bId: string }) =>
      row.aId === 'elabe-2026-11-14-philippe' &&
      row.bId === 'elabe-2026-11-14-attal',
  );
  expect(pair).toBeTruthy();
  await selector.selectOption(pair.id);
  const detail = page.locator('#' + pair.id);
  await expect(
    detail.getByRole('row', { name: /Jean-Luc Mélenchon/ }),
  ).toContainText('+0,5 pt');
  await expect(
    detail.getByRole('row', { name: /Gabriel Attal/ }),
  ).toContainText('Non testé');
  await expect(
    detail.getByRole('link', {
      name: 'Lire le tableau et la méthode de l’institut',
    }),
  ).toHaveAttribute(
    'href',
    'https://elabe.fr/fichier-pdf/13399-les-francais-et-lelection-presidentielle-2027/#page=8',
  );
  await page.goto('/radar/editions/');
  const archives = await (await request.get('/api/radar/archives.json')).json();
  if (archives.length > 0) {
    await page
      .getByLabel('Édition attestée au plus tard le')
      .fill('2020-01-01');
    await expect(page.getByRole('status')).toContainText(
      'Aucune édition vérifiée à cette date',
    );
  } else {
    await expect(
      page.getByText(
        'Aucune édition antérieure du Radar n’a encore été vérifiée en ligne.',
      ),
    ).toBeVisible();
  }
});
