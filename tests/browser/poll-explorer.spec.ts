import { test, expect } from '@playwright/test';
import { pollSeries } from '../../src/lib/features.mjs';

test('le classement et les duels ouvrent le bon scénario et la page de ses résultats', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bars = page.locator('#poll-bars');
  const source = page.locator('#poll-quick-source');
  const duels = page.locator('.poll-duels a');
  const alternatives = page.locator('#poll-related');
  await page.goto('/sondages/#enquete=elabe-2026-12-10-p8');
  await expect(page.locator('#poll-scenario')).toBeEnabled();
  await expect(bars.locator('.poll-bar-row')).toHaveCount(15);
  await expect(bars.locator('.poll-bar-row').nth(2)).toBeInViewport();
  await expect(source).toHaveAttribute('href', /#page=8$/);
  await expect(page.locator('#poll-sample')).toContainText('non précisé');
  const scale = bars.locator('.poll-scale span').last();
  const max = parseFloat(await scale.innerText());
  const lisnard = bars
    .locator('.poll-bar-row')
    .filter({ hasText: 'David Lisnard' });
  await expect(lisnard).toContainText('14,5 %');
  expect(
    (Number(await lisnard.locator('.poll-bar-fill').getAttribute('width')) *
      max) /
      100,
  ).toBeCloseTo(14.5);
  await page.locator('#poll-jump').press('Enter');
  await expect(alternatives).toBeFocused();
  await expect(page).toHaveURL(/#enquete=elabe-2026-12-10-p8$/);
  await expect(duels).toHaveCount(4);
  await expect(alternatives.locator('.poll-lists a')).toHaveCount(4);
  const duel = duels.filter({ hasText: 'David Lisnard' });
  await expect(duel.locator('strong')).toHaveText(['50,5 %', '49,5 %']);
  await duel.press('Enter');
  await expect(page.locator('#poll-results-heading')).toBeFocused();
  await expect(page).toHaveURL(/#enquete=elabe-2026-12-10-p26$/);
  await expect(source).toHaveAttribute('href', /#page=26$/);
  await expect(bars.locator('.poll-bar-row > span')).toHaveText([
    'David Lisnard',
    'Marine Le Pen',
  ]);
  await expect(bars.locator('strong')).toHaveText(['50,5 %', '49,5 %']);
  await expect(bars.locator('.poll-split rect')).toHaveAttribute(
    'width',
    '50.5',
  );
  await expect(page.locator('#poll-no-intention')).toContainText('31 %');
  await expect(duels).toHaveCount(3);
  await expect(duel).toHaveCount(0);
  await alternatives
    .locator('a[href="#enquete=elabe-2026-12-10-p15"]')
    .press('Enter');
  await expect(source).toHaveAttribute('href', /#page=15$/);
  await expect(lisnard).toContainText('21 %');
  await expect(bars.locator('.poll-split')).toHaveCount(0);
  expect(parseFloat(await scale.innerText())).toBe(max);
  expect(
    (Number(await lisnard.locator('.poll-bar-fill').getAttribute('width')) *
      max) /
      100,
  ).toBeCloseTo(21);
});

test('un seuil reste un seuil et la source directe distingue rapport et notice', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/sondages/#enquete=opinionway-2026-11-12-10371-p13');
  const row = page
    .locator('.poll-bar-row')
    .filter({ hasText: 'Karim Bouamrane' });
  await expect(row).toContainText('Moins de 1 %');
  await expect(row.locator('svg')).toHaveCount(0);
  await expect(page.locator('#poll-sample')).toContainText('611');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto('/sondages/#enquete=odoxa-2026-10-14-philippe');
  await expect(page.locator('#poll-quick-source')).toHaveAttribute(
    'href',
    /\.pdf#page=12$/,
  );
  await expect(page.locator('#poll-method [data-poll-notice]')).toHaveAttribute(
    'href',
    /#page=1$/,
  );
});

test('les dernières enquêtes sont datées et le classement reprend la date de la vague ouverte au clavier', async ({
  page,
}) => {
  await page.goto('/sondages/#enquete=elabe-2026-12-10-p8');
  await expect(page.locator('#poll-scenario')).toBeEnabled();
  await expect(page.locator('#poll-date-value')).toHaveAttribute(
    'datetime',
    '2026-12-12',
  );
  await expect(page.locator('#poll-fieldwork')).toContainText(
    '11 décembre 2026',
  );

  const recent = page.getByRole('navigation', { name: 'Dernières enquêtes' });
  const endDates = await recent
    .locator('time')
    .evaluateAll((times) =>
      times.map((time) => time.getAttribute('datetime')!),
    );
  expect(endDates.length).toBeGreaterThan(4);
  expect(endDates).toEqual([...endDates].sort().reverse());
  await expect(
    recent.locator('a[href^="/sondages/enquetes/#"]').first(),
  ).toBeVisible();
  const polls = recent.locator('a[data-poll-observation]');
  const surveys = await polls.evaluateAll((links) =>
    links.map((link) => link.getAttribute('data-poll-survey')),
  );
  expect(new Set(surveys).size).toBe(surveys.length);

  const latest = polls.first();
  const id = await latest.getAttribute('data-poll-observation');
  const fieldworkEnd = await latest.locator('time').getAttribute('datetime');
  await latest.press('Enter');
  await expect(page).toHaveURL(new RegExp('#enquete=' + id + '$'));
  await expect(page.locator('#poll-results-heading')).toBeFocused();
  await expect(latest).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#poll-name')).toHaveText(
    (await latest.locator('strong').innerText()).trim(),
  );
  await expect(page.locator('#poll-fieldwork')).toContainText(
    new Intl.DateTimeFormat('fr-FR', {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(new Date(fieldworkEnd! + 'T12:00:00Z')),
  );
  await page.goto('/sondages/#enquete=opinionway-commission-9689-p8');
  await expect(page.locator('#poll-date-label')).toHaveText('Fin du terrain');
  await expect(page.locator('#poll-date-value')).toHaveAttribute(
    'datetime',
    '2023-04-13',
  );
});

test('la date et les liens des enquêtes restent lisibles en anglais sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 780 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/polls/');
    await expect(page.locator('#poll-date-value')).toBeVisible();
    await expect(page.locator('#poll-fieldwork')).toContainText('Fieldwork');
    const recent = page.getByRole('navigation', { name: 'Latest surveys' });
    const href = await recent
      .locator('a[data-poll-observation]')
      .first()
      .getAttribute('href');
    expect(href).toMatch(/^\/en\/polls\/[^/]+\/#/);
    await expect(
      recent.locator('a[href^="/en/polls/other-studies/#"]').first(),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await recent.locator('a[data-poll-observation]').first().click();
    await expect(page.locator('h1')).toBeVisible();
    expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(href);
  } finally {
    await context.close();
  }
});

for (const edition of [
  {
    url: '/sondages/',
    width: 390,
    scenarios: 'Scénarios du premier tour',
    both: 'Gabriel Attal et Édouard Philippe',
    attal: 'Gabriel Attal sans Édouard Philippe',
    philippe: 'Édouard Philippe sans Gabriel Attal',
    embed: '/sondages/integrer/',
    studies: '/sondages/enquetes/',
    barometer: 'Baromètre de confiance politique de décembre 2026',
    trust: 'Confiance dans les personnalités politiques (1/2)',
  },
  {
    url: '/en/polls/',
    width: 1440,
    scenarios: 'First-round scenarios',
    both: 'Gabriel Attal and Édouard Philippe',
    attal: 'Gabriel Attal without Édouard Philippe',
    philippe: 'Édouard Philippe without Gabriel Attal',
    embed: '/en/polls/embed/',
    studies: '/en/polls/other-studies/',
    barometer: 'Political confidence barometer, December 2026',
    trust: 'Trust in political figures (1 of 2)',
  },
]) {
  test(`les trois hypothèses Harris sont accessibles dans ${edition.url}`, async ({
    page,
    request,
  }) => {
    const data = await (await request.get('/data/enquetes.json')).json();
    const latest = pollSeries(data.polls)
      .find((rows) => rows[0].round === 'premier')
      ?.at(-1);
    test.skip(
      latest?.surveyId !== 'harris-2026-12-15',
      'Une nouvelle vague a pris la tête du classement.',
    );
    await page.setViewportSize({ width: edition.width, height: 900 });
    await page.goto(edition.url);
    const lineups = page.getByRole('navigation', { name: edition.scenarios });
    const both = lineups.getByRole('link', { name: edition.both });
    const attal = lineups.getByRole('link', { name: edition.attal });
    const philippe = lineups.getByRole('link', { name: edition.philippe });
    const source = page.locator('#poll-quick-source');
    const chart = page.locator('#poll-bars');

    await expect(lineups.getByRole('link')).toHaveText([
      edition.both,
      edition.philippe,
      edition.attal,
    ]);
    await expect(both).toHaveAttribute('aria-current', 'true');
    await expect(philippe).toHaveAttribute(
      'href',
      edition.embed + 'harris-2026-12-20-10442-p40/',
    );
    await expect(page.locator('#poll-scenario')).toBeEnabled();
    await expect(source).toHaveAttribute('href', /#page=37$/);
    await expect(chart.locator('.poll-bar-row')).toHaveCount(13);
    await expect(lineups).toBeInViewport();
    await expect(chart.locator('.poll-bar-row').first()).toBeInViewport({
      ratio: 0.9,
    });
    expect((await lineups.boundingBox())!.y).toBeLessThan(
      (await chart.boundingBox())!.y,
    );

    await attal.press('Enter');
    await expect(attal).toBeFocused();
    await expect(attal).toHaveAttribute('aria-current', 'true');
    await expect(source).toHaveAttribute('href', /#page=43$/);
    await expect(chart).not.toContainText('Édouard Philippe');
    await expect(page).toHaveURL(/#enquete=harris-2026-12-20-10442-p43$/);

    await philippe.click();
    await expect(philippe).toHaveAttribute('aria-current', 'true');
    await expect(source).toHaveAttribute('href', /#page=40$/);
    await expect(chart).not.toContainText('Gabriel Attal');
  });

  test(`le baromètre du 24 décembre reste consultable dans ${edition.studies}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: edition.width, height: 900 });
    await page.goto(
      edition.studies + '#toluna-harris-confiance-politique-20261224',
    );
    const study = page.locator('#toluna-harris-confiance-politique-20261224');
    await expect(
      study.getByRole('heading', { name: edition.barometer }),
    ).toBeVisible();
    await study.getByText(edition.trust, { exact: true }).click();
    await expect(
      study.getByRole('listitem').filter({ hasText: 'David Lisnard' }),
    ).toContainText(/29\s*%/);
    await expect(
      study.locator('a[href$="Decembre-2026.pdf#page=23"]'),
    ).toBeVisible();
  });
}
