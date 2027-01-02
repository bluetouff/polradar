import { expect, test } from '@playwright/test';
import { expectEmptySeries } from './radar-empty-series';

test('le Radar explique les scénarios hors de son arrêté avec les mêmes comptes que son édition', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/radar/v1.json');
  expect(response.ok()).toBe(true);
  const { asOf, coverage, edition } = await response.json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/radar/');
  const counts = page.locator('.radar-edition-counts');
  await expect(page.locator('.rf h2').first()).toBeInViewport();
  await counts.scrollIntoViewIfNeeded();
  await expect(counts).toBeInViewport({ ratio: 1 });
  await expect(counts.locator('dd')).toHaveText(
    [edition.counts.surveys, coverage.reviewed, edition.counts.institutes].map(
      (count) => new Intl.NumberFormat('fr-FR').format(count),
    ),
  );
  await expect(page.locator('.radar-cutoff time')).toHaveAttribute(
    'datetime',
    asOf,
  );
  const status = page.locator('#perimetre-sondages-radar');
  const expected = [
    ['publication-apres-arret', 'Voir les sondages'],
    ['question-a-relire', 'Consulter les notices'],
    ['relecture-apres-arret', null],
  ] as const;
  const any = expected.some(([id]) => coverage.exclusions[id] > 0);
  if (!any) {
    await expect(status).toHaveCount(0);
    return;
  }
  await expect(status).toBeVisible();
  for (const [id, label] of expected) {
    const count = coverage.exclusions[id] ?? 0;
    const diagnostic = status.locator(`[data-motif="${id}"]`);
    if (!count) {
      await expect(diagnostic).toHaveCount(0);
      continue;
    }
    await expect(diagnostic).toContainText(
      new Intl.NumberFormat('fr-FR').format(count) + ' scénario',
    );
    if (label) {
      const link = diagnostic.getByRole('link', { name: label, exact: true });
      await expect(link).toBeVisible();
      expect((await request.get((await link.getAttribute('href'))!)).ok()).toBe(
        true,
      );
    }
  }
  const link = status.getByRole('link').first();
  if (await link.count()) {
    await page.locator('.rf a:visible').last().focus();
    await page.keyboard.press('Tab');
    await expect(link).toBeFocused();
  }
});

test('le catalogue Radar garde les preuves et renvoie à la formulation complète', async ({
  request,
}) => {
  const [index, full] = await Promise.all([
    request.get('/api/radar/index.json'),
    request.get('/api/radar/v1.json'),
  ]);
  expect(index.ok()).toBe(true);
  expect(full.ok()).toBe(true);
  expect((await index.body()).length).toBeLessThanOrEqual(2 << 20);
  const [catalogue, exportData] = await Promise.all([
    index.json(),
    full.json(),
  ]);
  expect(catalogue.sourceCommit).toBe(exportData.sourceCommit);
  for (const point of catalogue.emptyHistory) {
    expect(point.median).toBeNull();
    expect(point.institutes).toBe(0);
  }
  const histories = new Map(
    catalogue.items
      .filter((row: { history?: unknown[] }) => Array.isArray(row.history))
      .map((row: { id: string; history: unknown[] }) => [
        row.id,
        row.history.length ? row.history : catalogue.emptyHistory,
      ]),
  );
  expect(histories.size).toBe(exportData.series.length);
  for (const series of exportData.series)
    expect(histories.get(series.id)).toEqual(series.history);
  const references = new Map<string, { id: string; question: unknown }>(
    exportData.evidence.map((entry: { id: string; question: unknown }) => [
      entry.id,
      entry,
    ]),
  );
  expect(catalogue.archiveRegister).toBe('/api/radar/archives.json');
  const archives = await (await request.get(catalogue.archiveRegister)).json();
  const byId = new Map(
    catalogue.items.map((row: { id: string }) => [row.id, row]),
  );
  for (const { id, context, ...entry } of archives) {
    expect(byId.get(id)).toMatchObject({ id, ...entry });
    expect(byId.get(id)).not.toHaveProperty('context');
  }
  let documentedQuestions = 0;
  for (const item of catalogue.items) {
    if (!item.evidence) continue;
    expect(item.export).toBe('/api/radar/v1.json');
    for (const entry of item.evidence) {
      const { question, ...reference } = references.get(entry.id)!;
      if (question) documentedQuestions++;
      expect(entry).toEqual(reference);
    }
  }
  expect(documentedQuestions).toBeGreaterThan(0);
});

test('le parcours de comparaison nomme les hypothèses, les scores et les sources à 390 px', async ({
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
  const paths = page.getByRole('navigation', { name: 'Parcours du Radar' });
  await expect(
    paths.getByRole('link', { name: 'Lire les duels du second tour' }),
  ).toBeVisible();
  await paths
    .getByRole('link', { name: 'Comparer le premier tour' })
    .press('Enter');
  await expect(page).toHaveURL(/#hypotheses$/);
  const chart = page.locator('#hypotheses [data-radar-pair-chart]:visible');
  await expect(chart).toBeVisible();
  const comparison = page.locator('#hypotheses .radar-comparison:visible');
  await expect(
    comparison.locator('.radar-hypothesis-names dd strong'),
  ).toHaveCount(2);
  await expect(comparison.locator('.radar-hypothesis-names a')).toHaveCount(2);
  await expect(
    comparison.getByRole('heading', {
      name: 'Les écarts entre ces hypothèses',
    }),
  ).toBeVisible();
  const row = chart.locator('[data-radar-pair-row]').first();
  await expect(row.locator('th')).not.toBeEmpty();
  await expect(row.locator('[data-score]')).toHaveCount(2);
  for (const cell of await row.locator('[data-score]').all())
    await expect(cell).toHaveText(/%/);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
  await expect(page.locator('#hypotheses [data-radar-pair-chart]')).toHaveCount(
    1,
  );
  await expect(
    page.locator('#hypotheses a[href="/radar/enquetes/"]').first(),
  ).toBeVisible();
  await page.goto('/radar/enquetes/ifop-2026-11-27/');
  const featured = page.locator('#hypotheses .radar-comparison:visible');
  await expect(
    featured.getByText('16 noms proposés', { exact: true }),
  ).toBeVisible();
  await expect(
    featured.getByText('8 noms proposés dans cette liste.'),
  ).toBeVisible();
  await expect(
    featured.getByText(/8 noms proposés ici seulement/),
  ).toContainText('Édouard Philippe');
  const names = featured.getByText('Voir les 8 noms', { exact: true });
  await names.press('Enter');
  await expect(
    featured.getByText(
      /Bruno Retailleau, David Lisnard, Dominique de Villepin, Karim Bouamrane/,
    ),
  ).toBeVisible();
  const references = page.getByRole('navigation', {
    name: 'Comparaisons avec la liste de départ',
  });
  await expect(references.getByRole('link')).toHaveCount(6);
  const pair = page.getByLabel('Hypothèses à comparer');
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

test('le sélecteur limite les listes à une enquête et ouvre la paire dans son ordre publié', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/v1.json')).json();
  const id = 'ifop-2026-11-27';
  const pairs: {
    id: string;
    aId: string;
    bId: string;
    aNumber: number;
    bNumber: number;
  }[] = data.pairs.filter((p: { surveyId: string }) => p.surveyId === id);
  const target = pairs.find((p) => p.aNumber === 1 && p.bNumber === 4)!;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/radar/');
  const tools = page.locator('.rf-jumps a[href="#qualifications"]');
  await expect(tools).toBeInViewport();
  await tools.press('Enter');
  await expect(page.locator('#radar-question')).toBeInViewport();
  await page
    .getByRole('link', { name: 'Comparer le premier tour', exact: true })
    .press('Enter');
  await expect(page.locator('[data-radar-pair-row]').first()).toBeInViewport();
  const menu = page.locator('[data-comparison-menu]');
  await menu.locator(':scope > summary').press('Enter');
  await page.keyboard.press('Tab');
  const survey = menu.locator('#radar-survey');
  await expect(survey).toBeFocused();
  await survey.selectOption('harris-2026-12-02');
  await expect(menu.locator('#radar-second option')).toHaveCount(1);
  await survey.selectOption(id);
  await menu.locator('#radar-first').selectOption(target.bId);
  const available = menu.locator('#radar-second option');
  const expected = pairs.flatMap((p) =>
    p.aId === target.bId ? [p.bId] : p.bId === target.bId ? [p.aId] : [],
  );
  expect(
    await available.evaluateAll((options) =>
      options.map((node) => (node as HTMLOptionElement).value),
    ),
  ).toEqual(expected);
  await menu.locator('#radar-second').selectOption(target.aId);
  const link = menu.getByRole('link', { name: 'Comparer 1 et 4' });
  const path = '/radar/enquetes/' + id + '/#' + target.id;
  await expect(link).toHaveAttribute('href', new URL(path, page.url()).href);
  await link.press('Enter');
  await expect(page).toHaveURL(path);
  const panel = page.locator('#' + target.id);
  await expect(panel).toBeVisible();
  await expect(panel.locator('.radar-hypothesis-names dt')).toHaveText([
    'Hypothèse 1',
    'Hypothèse 4',
  ]);
  const sort = panel.getByLabel('Trier par');
  await sort.selectOption('gap');
  const rows = panel.locator('tbody tr');
  await expect(rows.first()).toContainText('Gabriel Attal');
  await expect(rows.first().locator('.radar-score-a')).toHaveAttribute(
    'width',
    '3',
  );
  await expect(rows.first().locator('.radar-score-b')).toHaveAttribute(
    'width',
    '13',
  );
  await sort.selectOption('first');
  await expect(rows.nth(2)).toContainText('David Lisnard');
  await sort.selectOption('second');
  await expect(rows.nth(2)).toContainText('Raphaël Glucksmann');
  await sort.selectOption('top');
  await expect(rows.nth(3)).toContainText('David Lisnard');
  await page.setViewportSize({ width: 320, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('un score sous le seuil reste distinct d’un écart nul, même après filtrage', async ({
  page,
}) => {
  await page.goto('/radar/enquetes/opinionway-presitrack-2026-12-08/');
  await page.locator('#hypotheses-selection').selectOption({ index: 0 });
  const table = page.locator('[data-radar-scores]:visible');
  const records = table.locator('tbody');
  const riner = records.getByRole('row', { name: /Teddy Riner/ });
  await expect(riner.locator('[data-score]')).toHaveText(['< 1 %', '< 1 %']);
  await expect(riner.locator('rect')).toHaveCount(0);
  const absent = records.getByRole('row', { name: /Gabriel Attal/ });
  await expect(absent).toContainText('Non testé');
  await expect(absent.locator('rect')).toHaveCount(1);
  const count = await table.locator('tbody tr').count();
  const filter = table.getByRole('checkbox');
  await filter.press('Space');
  await expect(filter).toBeFocused();
  await expect(table.locator('tbody tr')).toHaveCount(count - 2);
  await expect(riner).toHaveCount(0);
  await expect(absent).toHaveCount(0);
  await expect(
    records
      .getByRole('row', { name: /Marine Le Pen/ })
      .locator('.radar-delta-mark'),
  ).toHaveText(/0\s*pt/);
  await filter.press('Space');
  await expect(table.locator('tbody tr')).toHaveCount(count);
});

test('les duels restent consultables sur le Radar et retrouvent leur enquête au rechargement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto('/radar/');
  await page
    .getByRole('navigation', { name: 'Parcours du Radar' })
    .getByRole('link', { name: /duels/ })
    .press('Enter');
  await expect(page).toHaveURL('/radar/#duels');
  const select = page.locator('#duels-selection');
  const id = 'duels-opinionway-cnews-2026-11-25';
  await select.selectOption(id);
  await expect(page).toHaveURL('/radar/#' + id);
  await page.reload();
  await expect(select).toHaveValue(id);
  const duels = page.locator('#duels [data-duel]:visible');
  await expect(duels).toHaveCount(4);
  await expect(duels.filter({ hasText: 'Édouard Philippe' })).toContainText(
    '41 %',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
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
  await page.locator('[data-comparison-menu] > summary').press('Enter');
  const comparisonLinks = page.locator('[data-survey="ifop-2026-11-27"]');
  await comparisonLinks.locator('summary').press('Enter');
  await expect(comparisonLinks.getByRole('link')).toHaveCount(21);
  await expect(comparisonLinks.getByRole('link').first()).toHaveAttribute(
    'href',
    /^\/radar\/enquetes\/ifop-2026-11-27\/#paire-/,
  );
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

  if (!data.series.length) {
    await page.goto('/radar/#series');
    await expectEmptySeries(page, data, 'fr');
  } else {
    const series = data.series.find(
      (row: { legacyIds: string[]; observations: unknown[] }) =>
        row.legacyIds.length > 0 && row.observations.length > 0,
    );
    await page.goto('/radar/#' + series.legacyIds[0]);
    await expect(page.locator('#' + series.id)).toBeVisible();
    await expect(
      page
        .locator('#' + series.id)
        .getByRole('link', { name: /Résultats, page/ })
        .first(),
    ).toBeVisible();
  }
  const terrain = data.chronology.terrains[1];
  await page.goto('/radar/#terrain-' + terrain.id);
  await expect(page.locator('#terrain-' + terrain.id)).toBeVisible();
  const event = data.chronology.events[1];
  await page.goto('/radar/#evenement-' + event.id);
  await expect(page.locator('#evenement-' + event.id)).toBeVisible();
  const nextEvent = data.chronology.events[0];
  const nextId = 'evenement-' + nextEvent.id;
  const nextLink = page.locator(
    '#chronologie-catalogue a[href="#' + nextId + '"]',
  );
  await nextLink.press('Enter');
  await expect(page.locator('#evenement-' + event.id)).toBeHidden();
  await expect(
    page.locator('#' + nextId + ' .radar-actions a').first(),
  ).toHaveAttribute('href', nextEvent.sources[0].url);
  await expect(page.locator('#' + nextId)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(320);
  await page.close();
});

test('le nom dans le graphique ouvre la mesure correspondante au clavier', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = await (await request.get('/api/radar/v1.json')).json();
  await page.goto('/radar/');
  const panel = page.locator('#hypotheses .radar-comparison');
  const id = await panel.getAttribute('id');
  const pair = data.pairs.find((row: { id: string }) => row.id === id);
  const related = data.series.filter(
    (row: { referenceObservationId: string }) =>
      [pair.aId, pair.bId].includes(row.referenceObservationId),
  );
  const links = panel.locator('.radar-person a');
  if (!related.length) {
    await expect(links).toHaveCount(0);
    return;
  }
  const link = links.first();
  const name = (await link.innerText()).trim();
  await link.press('Enter');
  const target = new URL(page.url()).hash;
  const series = related.find((row: { id: string }) => '#' + row.id === target);
  expect(series.name).toBe(name);
  await expect(page.locator('#series-group')).toHaveValue(series.candidateId);
  await expect(page.locator('#series-selection')).toHaveValue(series.id);
  const active = page.locator(target);
  await expect(
    active.getByRole('heading', { name, exact: true }),
  ).toBeInViewport();
  if (series.observations.length === 1) {
    const single = active.locator('[data-radar-follow-reading]');
    await expect(single.locator('time')).toHaveAttribute(
      'datetime',
      series.observations[0].end,
    );
    await expect(single.getByRole('link')).toBeVisible();
    await expect(active.locator('.radar-follow-plot')).toHaveCount(0);
  }
});

test('Suivre affiche les dates et les pages sources sur mobile, y compris pour un seul terrain', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const data = await (await request.get('/api/radar/v1.json')).json();
  await page.goto('/radar/#series');
  const comparable = data.series.find(
    (row: { observations: { end: string }[]; variation: { count: number } }) =>
      row.variation.count > 0 &&
      new Set(row.observations.map(({ end }) => end)).size > 1,
  );
  const first =
    comparable ??
    data.series.find(
      (row: { observations: unknown[] }) => row.observations.length > 0,
    );
  if (!first) {
    await expect(page.locator('#series')).toContainText(
      data.series.length
        ? 'Aucun score précis publié'
        : 'Aucune mesure documentée',
    );
    return;
  }
  const person = page.getByLabel('Candidat', { exact: true });
  const configuration = page.getByLabel('Hypothèse testée', { exact: true });
  await person.focus();
  await page.keyboard.press('Tab');
  await expect(configuration).toBeFocused();
  await person.selectOption(first.candidateId);
  const chosen = data.series.find(
    (row: { id: string }) => row.id === new URL(page.url()).hash.slice(1),
  );
  expect(chosen.candidateId).toBe(first.candidateId);
  if (comparable) expect(chosen.variation.count).toBeGreaterThan(0);
  const panel = page.locator('#' + chosen.id);
  const plot = panel.locator('.radar-follow-plot');
  const multiple = chosen.observations.length > 1;
  if (multiple) await expect(plot).toBeVisible();
  else {
    await expect(plot).toHaveCount(0);
    await expect(panel).toContainText('Une seule mesure sur la période');
  }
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
  if (isolated && isolated.id !== chosen.id) {
    await configuration.selectOption(isolated.id);
    const single = page.locator('#' + isolated.id);
    await expect(single).toContainText('Une seule mesure sur la période');
    await expect(single.locator('.radar-follow-plot')).toHaveCount(0);
    await expect(single.locator('[data-radar-follow-reading] a')).toBeVisible();
    await page.goBack();
  }
  await expect(configuration).toHaveValue(chosen.id);
  await page.reload();
  await expect(configuration).toHaveValue(chosen.id);
  if (multiple) await expect(plot).toBeVisible();
  else await expect(readings).toBeVisible();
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
  const selector = page.getByLabel('Hypothèse testée', { exact: true });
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
  if (!data.series.length) {
    await expectEmptySeries(page, data, 'fr');
  } else {
    const chosen = data.series.find(
      (row: { candidateId: string; variation: { count: number } }) =>
        row.candidateId === 'philippe' && row.variation.count > 0,
    );
    const person = page.locator('#series-group');
    const config = page.getByLabel('Hypothèse testée', { exact: true });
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
  }
  await page
    .getByLabel('Média du relevé mensuel')
    .selectOption({ label: 'France 2' });
  await expect(
    page.getByRole('region', { name: 'Chronologie mensuelle · France 2' }),
  ).toBeVisible();

  await page.goto('/radar/#chronologie');
  const survey = page.getByLabel('Sondage', { exact: true });
  const eventControl = page.getByLabel('Événement ou document (facultatif)', {
    exact: true,
  });
  const terrain = data.chronology.terrains[1];
  const event = data.chronology.events.find(
    (row: { dateKind: string }) => row.dateKind !== 'mise-a-jour',
  );
  await expect(eventControl).toHaveValue('');
  await expect(page.locator('[data-chron-step="event"]')).toBeHidden();
  await survey.selectOption('terrain-' + terrain.id);
  const during = eventControl.locator(
    'optgroup[label="Pendant les entretiens"] option',
  );
  const duringIds = data.chronology.events
    .filter(
      (row: { date: string }) =>
        row.date >= terrain.start && row.date <= terrain.end,
    )
    .map((row: { id: string }) => 'evenement-' + row.id);
  expect(
    await during.evaluateAll((options) =>
      options.map((node) => (node as HTMLOptionElement).value),
    ),
  ).toEqual(duringIds);
  await eventControl.selectOption('evenement-' + event.id);
  const marker = page.locator('[data-chron-scale] [data-event]');
  await expect(marker).toHaveAttribute('visibility', 'visible');
  const ends = await page
    .locator('[data-chron-scale] [data-period]')
    .evaluate((line) => [
      Number(line.getAttribute('x1')),
      Number(line.getAttribute('x2')),
    ]);
  const position = Number(await marker.getAttribute('x1'));
  expect(position < ends[0]).toBe(event.date < terrain.start);
  expect(position > ends[1]).toBe(event.date > terrain.end);
  await expect(
    page
      .locator('article#terrain-' + terrain.id)
      .getByRole('link', { name: /Notice, page/ }),
  ).toBeVisible();
  await expect(page.locator('article#evenement-' + event.id)).toBeVisible();
  await expect(page.locator('[data-chron-relation]')).not.toBeEmpty();
  await expect(page.locator('[data-chron-label="start"]')).toHaveAttribute(
    'datetime',
    terrain.start,
  );
  await expect(page.locator('[data-chron-label="end"]')).toHaveAttribute(
    'datetime',
    terrain.end,
  );
  await expect(
    page.locator('[data-chron-label="publication"]'),
  ).toHaveAttribute('datetime', terrain.published);
  await expect(page.locator('[data-chron-label="event"]')).toHaveAttribute(
    'datetime',
    event.date,
  );
  const displayedDates = await page
    .locator('[data-chron-dates] li:visible')
    .evaluateAll((items) =>
      items.map((item) => item.querySelector('time')!.dateTime),
    );
  expect(displayedDates).toEqual(
    [terrain.start, terrain.published, event.date].sort(),
  );
  await eventControl.selectOption('');
  await expect(marker).toHaveAttribute('visibility', 'hidden');
  await expect(page.locator('[data-chron-step="event"]')).toBeHidden();
  await expect(page.locator('[data-chron-relation]')).toBeHidden();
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

test('les archives regroupent les versions d’une date et préservent la recherche historique', async ({
  page,
  request,
}) => {
  const rows = (await (
    await request.get('/api/radar/archives.json')
  ).json()) as {
    asOf: string;
    url: string;
    publishedAt: string | null;
    observedAt: string;
  }[];
  test.skip(!rows.length, 'Aucune édition conservée dans ce corpus');
  const byDay = Map.groupBy(rows, (row) => row.asOf);
  await page.goto('/radar/editions/');
  await expect(page.locator('[data-archive-day]')).toHaveCount(byDay.size);
  const day = [...byDay]
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 8)
    .find(([, editions]) => editions.length > 7)?.[0];
  if (day) {
    const group = page
      .locator('[data-archive-day]')
      .filter({ has: page.locator('h3 time[datetime="' + day + '"]') });
    await group.locator('summary').press('Enter');
    await expect(group.locator('[data-archive-older]:visible')).toHaveCount(6);
    await group.getByRole('button', { name: 'Page suivante' }).press('Enter');
    await expect(group.locator('[aria-current=page]')).toHaveText('2');
  }
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
  const cutoff = date.format(new Date(rows.at(-1)!.observedAt));
  const expected = rows.find(
    (row) => date.format(new Date(row.publishedAt ?? row.observedAt)) <= cutoff,
  )!;
  await page.getByLabel('Édition attestée au plus tard le').fill(cutoff);
  await expect(page.locator('#archive-match a')).toHaveAttribute(
    'href',
    expected.url,
  );
  await expect(page.locator('#editions-resultats')).toBeHidden();
  await page
    .getByRole('button', { name: 'Effacer', exact: true })
    .press('Enter');
  await expect(page.locator('#editions-resultats')).toBeVisible();
});

test('chaque duel OpinionWay nomme les deux candidats à côté de leurs scores à 320 px', async ({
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
    const duels = page.locator('#duels [data-duel]');
    await expect(duels).toHaveCount(4);
    const philippe = page.locator('#opinionway-2026-11-26-10400-p13');
    for (const [name, score] of [
      ['Marine Le Pen', '59 %'],
      ['Édouard Philippe', '41 %'],
    ]) {
      const reading = philippe
        .locator('[data-duel-score]')
        .filter({ has: page.getByText(name, { exact: true }) });
      await expect(reading.locator('dd')).toHaveText(score);
    }
    await expect(philippe).toContainText('482 intentions de vote exprimées');
    await expect(philippe).toContainText('912 inscrits interrogés');
    await expect(
      philippe.getByRole('link', { name: 'Notice, p. 13' }),
    ).toHaveAttribute(
      'href',
      /^https:\/\/www\.commission-des-sondages\.fr\/.*#page=13$/,
    );
    await expect(philippe).toContainText('29 %');
    await expect(
      philippe.getByRole('link', { name: 'Résultats, p. 28' }),
    ).toHaveAttribute('href', /^https:\/\/www\.opinion-way\.com\/.*#page=28$/);
    const lisnard = duels.filter({ hasText: 'David Lisnard' });
    await expect(lisnard).toContainText('45 %');
    await expect(lisnard).toContainText('55 %');
    await expect(lisnard).toContainText('451');
    await expect(
      lisnard.getByRole('link', { name: 'Résultats, p. 19' }),
    ).toBeVisible();
    await expect(duels.filter({ hasText: 'Raphaël Glucksmann' })).toContainText(
      '513',
    );
    await expect(page.locator('#duels')).not.toContainText('Score adverse');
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
  await page.goto('/radar/enquetes/' + pair.surveyId + '/#' + pair.id);
  const studio = page
    .locator('#' + pair.id)
    .getByRole('link', { name: 'Ouvrir au Studio' });
  await expect(studio).toHaveAttribute(
    'href',
    '/studio/#' + id + '?revision=' + data.sourceCommit,
  );
  await studio.click();
  await expect(page.locator('#studio-title')).toContainText(pair.institute);
  await expect(page.locator('#studio-img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml;base64/,
  );
  await page.getByText('Citer le graphique', { exact: true }).click();
  const citation = page.locator('#studio-citation');
  await expect(citation).not.toHaveValue('');
  const reference = await citation.inputValue();
  expect(reference).toContain(pair.institute);
  expect(reference).toContain(pair.protocolUrl);
  expect(reference).toContain(published.fige);
  expect(reference).toContain('CC BY 4.0');
  await page.getByText('Édition archivée', { exact: true }).click();
  await expect(page.locator('#studio-archive-link')).toHaveAttribute(
    'href',
    new URL(published.fige).pathname,
  );
  await page.goto('/studio/#' + id + '?revision=' + '0'.repeat(40));
  await expect(page.locator('#studio-status')).toContainText('indisponible');
  await expect(page.locator('#studio-proof')).toBeHidden();
});

test('La chronologie conserve les liens et ne charge les titres vérifiés qu’au choix d’un événement', async ({
  page,
  request,
}) => {
  type Event = { id: string; sources: { title: string; url: string }[] };
  const { chronology } = await (await request.get('/api/radar/v1.json')).json();
  const events: Event[] = chronology.events;
  test.skip(
    !events.length || !chronology.terrains.length,
    'Chronologie sans événement ou sondage',
  );
  const path = '/data/radar-sources.json';
  const titles = events.map((e) => e.sources.map((ref) => ref.title));
  const links = page.locator('[data-chron-group="event"] .radar-actions a');
  const choice = page.locator('#chron-evenement');
  let requests = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === path) requests++;
  });
  await page.goto('/radar/#chronologie');
  await expect(choice).toBeEnabled();
  expect(requests).toBe(0);
  const urls = () =>
    links.evaluateAll((items) => items.map((a) => a.getAttribute('href')));
  const retired = 'https://parti-equinoxe.fr/12734-2/';
  const expected = events.flatMap((e) =>
    e.sources.map(({ url }) => (url === retired ? null : url)),
  );
  expect(await urls()).toEqual(expected);
  const initial = await links.allTextContents();
  expect(initial.every((label) => label.trim())).toBe(true);
  await choice.selectOption('evenement-' + events[0].id);
  await expect(links).toHaveText(titles.flat());
  expect(await urls()).toEqual(expected);
  expect(requests).toBe(1);

  await page.route('**' + path, (r) =>
    r.fulfill({ json: titles.map((row) => row.map(() => 'Autre édition')) }),
  );
  await page.reload();
  await expect(choice).toBeEnabled();
  await expect.poll(() => requests).toBe(2);
  await expect(links).toHaveText(initial);
  expect(await urls()).toEqual(expected);
});
