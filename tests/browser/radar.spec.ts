import { expect, test } from '@playwright/test';

test('le Radar affiche deux lignes lisibles à 390 × 844 et reste utilisable au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const thirdParties: string[] = [];
  page.on('request', (request) => {
    if (
      page.url().startsWith('http') &&
      !request.isNavigationRequest() &&
      request.url().startsWith('http') &&
      new URL(request.url()).origin !== new URL(page.url()).origin
    )
      thirdParties.push(request.url());
  });
  await page.goto('/radar/');
  await expect(
    page.getByRole('heading', { name: 'Le Radar', exact: true }),
  ).toBeVisible();
  const chart = page.locator('#hypotheses [data-radar-pair-chart]:visible');
  await expect(chart).toBeVisible();
  const rows = chart.locator('[data-radar-pair-row]');
  const mobile = await rows.evaluateAll((elements) =>
    elements.slice(0, 2).map((row) => ({
      bottom: row.getBoundingClientRect().bottom,
      label: row.querySelector('th')?.textContent?.trim(),
      font: parseFloat(getComputedStyle(row.querySelector('th')!).fontSize),
      marks: Array.from(row.querySelectorAll('meter'), (meter) => ({
        value: meter.value,
        width: meter.getBoundingClientRect().width,
        max: meter.max,
      })),
    })),
  );
  expect(mobile).toHaveLength(2);
  for (const row of mobile) {
    expect(row.bottom).toBeLessThan(786);
    expect(row.label).toBeTruthy();
    expect(row.font).toBeGreaterThanOrEqual(15);
    expect(row.marks).toHaveLength(2);
    expect(
      row.marks.every(
        (mark) => mark.width > 30 && mark.value >= 0 && mark.value <= mark.max,
      ),
    ).toBe(true);
  }
  await expect(page.locator('#hypotheses [data-radar-pair-chart]')).toHaveCount(
    1,
  );
  await expect(
    page.locator('#hypotheses a[href="/radar/enquetes/"]').first(),
  ).toBeVisible();
  await page.goto('/radar/enquetes/ifop-2026-11-27/');
  const references = page.getByRole('navigation', {
    name: 'Comparaisons à l’hypothèse de référence',
  });
  await expect(references.getByRole('link')).toHaveCount(6);
  const pair = page.getByLabel('Paire A/B');
  await expect(pair.locator('option')).toHaveCount(21);
  await references.getByRole('link').first().press('Enter');
  const first = new URL(page.url()).hash;
  expect(first).toMatch(/^#paire-/);
  await pair.selectOption({ index: 20 });
  const second = new URL(page.url()).hash;
  expect(second).not.toBe(first);
  await expect(page.locator(second)).toBeVisible();
  await page.goBack();
  await expect(page.locator(first)).toBeVisible();
  await expect(pair).toHaveValue(first.slice(1));
  await page.reload();
  await expect(page.locator(first)).toBeVisible();
  const proofs = page.locator(first).getByText('Voir les preuves et les bases');
  await proofs.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.locator(first).getByRole('link', {
      name: 'Lire le tableau et la méthode de l’institut',
    }),
  ).toBeVisible();
  expect(thirdParties).toEqual([]);
});

test('les choix de la page et les anciens liens restent lisibles sans JavaScript', async ({
  browser,
  request,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 900 },
  });
  const data = await (await request.get('/api/radar/v1.json')).json();
  await page.goto('/');
  const teaser = page.getByRole('region', { name: 'Le Radar', exact: true });
  await expect(teaser.locator('time').first()).toHaveAttribute(
    'datetime',
    data.asOf,
  );
  const link = teaser.getByRole('link', { name: /Comparer les scénarios/ });
  const featuredHref = (await link.getAttribute('href'))!;
  const featuredId = featuredHref.split('#')[1];
  expect(data.pairs.some(({ id }: { id: string }) => id === featuredId)).toBe(
    true,
  );
  await link.press('Enter');
  await expect(page).toHaveURL(
    (url) => url.pathname + url.hash === featuredHref,
  );
  await expect(page.locator('#' + featuredId)).toHaveAttribute(
    'data-default',
    'true',
  );
  await expect(
    page.getByRole('heading', { name: 'Le Radar', exact: true }),
  ).toBeVisible();
  await expect(
    page.locator('#hypotheses [data-radar-pair-chart]:visible'),
  ).toBeVisible();
  const otherPair = data.pairs.find(
    (row: { aId: string; bId: string }) =>
      row.aId === 'elabe-2026-11-14-philippe' &&
      row.bId === 'elabe-2026-11-14-attal',
  );
  expect(otherPair.id).not.toBe(featuredId);
  const href = '#' + otherPair.id;
  await page.goto('/radar/' + href);
  const legacy = page.locator('a' + href);
  await expect(legacy).toBeVisible();
  await legacy.click();
  await expect(page).toHaveURL('/radar/enquetes/elabe-2026-11-12/' + href);
  const detail = page.locator(href);
  await expect(detail).toBeVisible();
  await expect(
    page.locator('#hypotheses [data-radar-pair-chart]:visible'),
  ).toHaveCount(1);
  await expect(
    detail.getByRole('columnheader', { name: /Écart/ }),
  ).toBeVisible();
  await detail.getByText('Voir les preuves et les bases').click();
  await expect(
    detail.getByRole('link', {
      name: 'Lire le tableau et la méthode de l’institut',
    }),
  ).toBeVisible();

  const series = data.series.find(
    (row: { legacyIds: string[]; observations: unknown[] }) =>
      row.legacyIds.length > 0 && row.observations.length > 0,
  );
  await page.goto('/radar/#' + series.legacyIds[0]);
  await expect(page.locator('#' + series.id)).toBeVisible();
  await expect(
    page
      .locator('#' + series.id)
      .getByRole('link', { name: /Résultats p\./ })
      .first(),
  ).toBeVisible();
  const terrain = data.chronology.terrains[1];
  await page.goto('/radar/#terrain-' + terrain.id);
  await expect(page.locator('#terrain-' + terrain.id)).toBeVisible();
  const event = data.chronology.events[1];
  await page.goto('/radar/#evenement-' + event.id);
  await expect(page.locator('#evenement-' + event.id)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await page.close();
});

test('Suivre affiche les dates et les pages sources sur mobile, y compris pour un seul terrain', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = await (await request.get('/api/radar/v1.json')).json();
  const comparable = data.series.find(
    (row: {
      candidateId: string;
      observations: { end: string }[];
      variation: { count: number };
    }) =>
      row.candidateId === 'glucksmann' &&
      row.variation.count > 0 &&
      new Set(row.observations.map(({ end }) => end)).size > 1,
  );
  test.skip(
    !comparable,
    'Aucune série attestée pour ce candidat dans cette édition',
  );
  await page.goto('/radar/#series');
  const person = page.getByLabel('Candidat', { exact: true });
  const configuration = page.getByLabel('Configuration', { exact: true });
  await person.focus();
  await page.keyboard.press('Tab');
  await expect(configuration).toBeFocused();
  await person.selectOption(comparable.candidateId);
  const chosen = data.series.find(
    (row: { id: string }) => row.id === new URL(page.url()).hash.slice(1),
  );
  expect(chosen.variation.count).toBeGreaterThan(0);
  const panel = page.locator('#' + chosen.id);
  const plot = panel.locator('.radar-follow-plot');
  await expect(plot).toBeVisible();
  const readings = panel.locator('[data-radar-follow-reading]');
  const expected = chosen.observations.toReversed();
  await expect(readings).toHaveCount(expected.length);
  for (const [index, observation] of expected.entries()) {
    const reading = readings.nth(index);
    await expect(reading.locator('time')).toHaveAttribute(
      'datetime',
      observation.end,
    );
    await expect(reading).toContainText(observation.institute);
    const score = new Intl.NumberFormat('fr-FR', {
      maximumFractionDigits: 2,
    }).format(observation.value);
    await expect(reading.locator('strong')).toHaveText(score + ' %');
    const evidence = data.evidence.find(
      (row: { id: string }) => row.id === observation.observationId,
    );
    await expect(reading.getByRole('link')).toBeVisible();
    await expect(reading.getByRole('link')).toHaveAttribute(
      'href',
      evidence.result.url,
    );
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);

  const isolated = data.series.find(
    (row: { candidateId: string; observations: unknown[] }) =>
      row.candidateId === chosen.candidateId && row.observations.length === 1,
  );
  if (isolated) {
    await configuration.selectOption(isolated.id);
    const single = page.locator('#' + isolated.id);
    await expect(single).toContainText('Une seule mesure sur la période');
    await expect(single.locator('.radar-follow-plot')).toHaveCount(0);
    await expect(single.locator('[data-radar-follow-reading] a')).toBeVisible();
    await page.goBack();
  }
  await expect(configuration).toHaveValue(chosen.id);
  await page.reload();
  await expect(plot).toBeVisible();
});

test('Suivre ouvre les séries historiques d’un candidat et cite chaque terrain', async ({
  browser,
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/v1.json')).json();
  const series = data.historicalSeries.find(
    (row: { candidateId: string; referenceObservationId: string }) =>
      row.candidateId === 'melenchon' &&
      row.referenceObservationId === 'harris-2026-11-23-duel-melenchon',
  );
  expect(series.observations).toHaveLength(6);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/radar/#series');
  await page
    .getByRole('link', { name: 'Historique des sondages comparables' })
    .click();
  await page
    .getByRole('link', { name: 'Jean-Luc Mélenchon', exact: true })
    .click();
  const selector = page.getByLabel('Configuration', { exact: true });
  await selector.selectOption(series.id);
  await expect(page).toHaveURL(new RegExp(series.url + '$'));
  const panel = page.locator('#' + series.id);
  await expect(panel.locator('.radar-follow-connection')).toBeVisible();
  const records = panel.locator('[data-radar-follow-reading]');
  await expect(records).toHaveCount(series.observations.length);
  for (const [i, observation] of series.observations.toReversed().entries()) {
    const reading = records.nth(i);
    await expect(reading.locator('time')).toHaveAttribute(
      'datetime',
      observation.end,
    );
    const evidence = data.evidence.find(
      (row: { id: string }) => row.id === observation.observationId,
    );
    await expect(reading.getByRole('link')).toHaveAttribute(
      'href',
      evidence.result.url,
    );
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);

  const fallback = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 844 },
  });
  await fallback.goto(series.url);
  await expect(fallback.locator('#' + series.id)).toBeVisible();
  await expect(
    fallback.locator('#' + series.id + ' [data-radar-follow-reading]'),
  ).toHaveCount(6);
  await fallback.close();
});

test('les séries et la frise conservent leurs observations, dates et sources', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/v1.json')).json();
  await page.goto('/radar/#series');
  const chosen = data.series.find(
    (row: { candidateId: string; variation: { count: number } }) =>
      row.candidateId === 'philippe' && row.variation.count > 0,
  );
  const person = page.locator('#series-group');
  const config = page.getByLabel('Configuration', { exact: true });
  await person.selectOption('philippe');
  if (chosen) await config.selectOption(chosen.id);
  const target = page.locator(new URL(page.url()).hash);
  await expect(target).toBeVisible();
  await expect(
    target.getByRole('heading', { name: 'Édouard Philippe' }),
  ).toBeVisible();
  await target.getByText('Voir les données et les notices').click();
  await expect(
    target.getByRole('link', { name: /Résultats, page/ }).first(),
  ).toBeVisible();
  await page
    .getByLabel('Média du relevé mensuel')
    .selectOption({ label: 'France 2' });
  await expect(
    page.getByRole('region', { name: 'Chronologie mensuelle · France 2' }),
  ).toBeVisible();

  await page.goto('/radar/#chronologie');
  const survey = page.getByLabel('Enquête de référence');
  const eventControl = page.getByLabel('Repère de campagne', { exact: true });
  const terrain = data.chronology.terrains[1];
  const event = data.chronology.events.find(
    (row: { dateKind: string }) => row.dateKind !== 'mise-a-jour',
  );
  await survey.selectOption('terrain-' + terrain.id);
  await eventControl.selectOption('evenement-' + event.id);
  await expect(page.locator('article#terrain-' + terrain.id)).toContainText(
    'Publication',
  );
  await expect(page.locator('article#evenement-' + event.id)).toBeVisible();
  await expect(page.locator('[data-chron-relation]')).not.toBeEmpty();
  const plot = page.locator('.radar-timeline-plot');
  const marker = plot.locator('[data-chron-position="event"]');
  await expect(plot).toBeVisible();
  await expect(marker).not.toHaveAttribute('visibility', 'hidden');
  await expect(plot.locator('[data-chron-position="guide"]')).toHaveAttribute(
    'x1',
    (await marker.getAttribute('x1'))!,
  );
  await eventControl.selectOption('');
  await expect(marker).toHaveAttribute('visibility', 'hidden');
  await expect(page.locator('[data-chron-label="event"]')).toHaveText('Aucun');
  await page.goBack();
  await expect(eventControl).toHaveValue('evenement-' + event.id);
  await page.reload();
  await expect(survey).toHaveValue('terrain-' + terrain.id);
  await expect(eventControl).toHaveValue('evenement-' + event.id);
  await page.getByText('Voir les preuves de datation').click();
  await expect(
    page.getByRole('link', {
      name: 'Données de la frise, heures vérifiées et sources',
    }),
  ).toBeVisible();
  const csv = await request.get('/api/radar/sondages-csv.txt');
  expect(csv.ok()).toBe(true);
  expect(await csv.text()).toContain('"fin terrain A","fin terrain B"');
  expect(data.methodVersion).toBe('radar-v2');
  const release = await (await request.get('/build.json')).json();
  expect(data.sourceCommit).toHaveLength(40);
  expect(data.sourceCommit).toBe(release.sourceCommit);
});

test('le comparateur de sondages conserve les preuves Élabe et les états non testés', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/v1.json')).json();
  const pair = data.pairs.find(
    (row: { aId: string; bId: string }) =>
      row.aId === 'elabe-2026-11-14-philippe' &&
      row.bId === 'elabe-2026-11-14-attal',
  );
  expect(pair).toBeTruthy();
  await page.goto('/sondages/comparer/#' + pair.id);
  await expect(page).toHaveURL('/radar/enquetes/elabe-2026-11-12/#' + pair.id);
  const detail = page.locator('#' + pair.id);
  const smallDelta = detail
    .getByRole('row', { name: /Jean-Luc Mélenchon/ })
    .locator('.radar-delta-mark[data-subdued]');
  await expect(smallDelta).toHaveText(/\+0,5\s*pt/);
  await expect(
    detail.getByRole('row', { name: /Gabriel Attal/ }),
  ).toContainText('Non testé');
  await detail.getByText('Voir les preuves et les bases').click();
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

test('les duels OpinionWay conservent leurs scores, leurs bases et leurs pages', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/radar/enquetes/opinionway-cnews-2026-11-25/');
    const matrix = page.locator('#duels table.radar-duel-table');
    await expect(matrix).toBeVisible();
    await expect(matrix.locator('tbody')).toHaveCount(4);
    await expect(
      matrix.getByRole('columnheader', { name: 'Marine Le Pen' }),
    ).toBeVisible();
    const lisnard = matrix
      .locator('tbody')
      .filter({ hasText: 'David Lisnard' });
    await expect(lisnard).toContainText('45 %');
    await expect(lisnard).toContainText('55 %');
    await expect(lisnard).toContainText('451');
    const report = lisnard.getByRole('link', { name: 'Résultats, p. 19' });
    await expect(report).toBeVisible();
    await expect(report).toHaveAttribute(
      'href',
      /^https:\/\/www\.opinion-way\.com\/.*#page=19$/,
    );
    await expect(
      matrix.locator('tbody').filter({ hasText: 'Raphaël Glucksmann' }),
    ).toContainText('513');
    await expect(matrix).not.toContainText('Non testé');
    await expect(page.locator('main')).not.toContainText(
      'premier média inconnu',
    );
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(320);
  } finally {
    await context.close();
  }
});

test('le Studio et l’édition SVG figée reprennent exactement la paire publique', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/v1.json')).json();
  const pair = data.pairs.find(
    (row: { aId: string; bId: string }) =>
      row.aId === 'elabe-2026-11-14-philippe' &&
      row.bId === 'elabe-2026-11-14-attal',
  );
  const id = 'radar-' + pair.id;
  const catalogue = await (
    await request.get('/api/documentation/graphiques.json')
  ).json();
  const published = catalogue.items.find(
    (item: { id: string }) => item.id === id,
  );
  const frozen = await request.get(new URL(published.fige).pathname);
  expect(frozen.ok()).toBe(true);
  const svg = await frozen.text();
  const source = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    return JSON.parse(doc.querySelector('metadata#studio-data')!.textContent!);
  }, svg);
  expect(source.rows[0][0]).toBe(data.sourceCommit);
  expect(source.rows[0][1]).toBe(data.methodVersion);
  expect(source.rows).toHaveLength(pair.results.length);
  for (const row of pair.results) {
    const exported = source.rows.find(
      (entry: unknown[]) => entry[3] === row.name,
    );
    expect(exported.slice(4, 9)).toEqual([
      row.a,
      row.b,
      row.delta,
      row.aStatus,
      row.bStatus,
    ]);
  }
  await page.goto('/studio/#' + id);
  await expect(page.locator('#studio-title')).toContainText(pair.institute);
  await expect(page.locator('#studio-img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml;base64/,
  );
  await page.getByText('Édition archivée', { exact: true }).click();
  await expect(page.locator('#studio-archive-link')).toHaveAttribute(
    'href',
    new URL(published.fige).pathname,
  );
});
