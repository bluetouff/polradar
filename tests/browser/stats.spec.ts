import { testOrigin } from './origin';
import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const row = (label: string, hits: number) => ({
  label,
  hits,
  profiles: 1,
  bytes: 100,
});
const panel = {
  visitors: [row('2026-11-18', 12)],
  requests: [row('/<img src=x onerror=alert(1)>', 12)],
  not_found: [],
  visit_time: [row('13', 12)],
  referring_sites: [row('example.org', 12)],
  browsers: [row('Fixture browser', 12)],
  status_codes: [row('2xx', 12)],
};
const view = { requests: 12, dailyProfiles: 1, bytes: 100, panels: panel };
const fixture = {
  schemaVersion: 1,
  status: 'ready',
  generatedAt: new Date().toISOString(),
  firstDate: '2026-11-18',
  lastDate: '2026-11-18',
  all: view,
  withoutKnownBots: {
    ...view,
    requests: 0,
    dailyProfiles: 0,
    bytes: 0,
    panels: Object.fromEntries(Object.keys(panel).map((k) => [k, []])),
  },
};
const audienceDay = (
  date: string,
  hits: number,
  profiles: number,
  filteredHits = 0,
  filteredProfiles = 0,
) => ({
  date,
  all: { hits, profiles, bytes: hits * 20 },
  withoutKnownBots: {
    hits: filteredHits,
    profiles: filteredProfiles,
    bytes: filteredHits * 20,
  },
});
const history = {
  startDate: '2025-11-19',
  endDate: '2026-11-18',
  days: [
    audienceDay('2026-03-29', 20, 7, 9, 3),
    {
      ...audienceDay('2026-11-18', 12, 1),
      all: { hits: 12, profiles: 1, bytes: 100 },
    },
  ],
  archived: [
    audienceDay('2025-10-25', 42, 9, 37, 8),
    audienceDay('2025-11-18', 22, 8, 21, 7),
  ],
};
const policy =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
test('le lecteur GoAccess fonctionne sous CSP stricte et garde les entrées de journal comme texte', async ({
  page,
}) => {
  const errors: string[] = [];
  const external: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (!r.url().startsWith(`${testOrigin}/`)) external.push(r.url());
  });
  await page.route('**/stats-qa/**', async (route) => {
    const file =
      new URL(route.request().url()).pathname.split('/').at(-1) || 'index.html';
    if (file === 'report.json')
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(fixture),
      });
    if (!['index.html', 'viewer.mjs', 'viewer.css'].includes(file))
      return route.abort();
    return route.fulfill({
      headers: { 'Content-Security-Policy': policy },
      contentType: file.endsWith('.mjs')
        ? 'text/javascript'
        : file.endsWith('.css')
          ? 'text/css'
          : 'text/html',
      body: await readFile(
        new URL(`../../deploy/goaccess/${file}`, import.meta.url),
        'utf8',
      ),
    });
  });
  await page.goto('/stats-qa/');
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#metrics')).toContainText('12');
  await expect(page.locator('img[src=x]')).toHaveCount(0);
  await expect(page.locator('#panels')).toContainText(
    '/<img src=x onerror=alert(1)>',
  );
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1,
      ),
    ).toBe(true);
  }
  await page.locator('#scope').selectOption('withoutKnownBots');
  await expect(page.locator('#metrics')).toContainText('0');
  await expect(page.locator('#daily-chart')).toContainText(
    'Aucune observation',
  );
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});
test('un rapport absent affiche une erreur, sans indicateur de remplacement', async ({
  page,
}) => {
  await page.route('**/stats-qa/**', async (route) => {
    const file =
      new URL(route.request().url()).pathname.split('/').at(-1) || 'index.html';
    if (file === 'report.json')
      return route.fulfill({ status: 503, body: 'Unavailable' });
    if (!['index.html', 'viewer.mjs', 'viewer.css'].includes(file))
      return route.abort();
    return route.fulfill({
      headers: { 'Content-Security-Policy': policy },
      contentType: file.endsWith('.mjs')
        ? 'text/javascript'
        : file.endsWith('.css')
          ? 'text/css'
          : 'text/html',
      body: await readFile(
        new URL(`../../deploy/goaccess/${file}`, import.meta.url),
        'utf8',
      ),
    });
  });
  await page.goto('/stats-qa/');
  await expect(page.locator('#feedback')).toContainText('Rapport indisponible');
  await expect(page.locator('#report')).toBeHidden();
  await expect(page.locator('#metrics')).toBeEmpty();
});

test('les uniques et les référents externes sont visibles ensemble sans additionner les uniques des sites', async ({
  page,
}) => {
  const data = structuredClone(fixture);
  data.all = {
    ...view,
    requests: 20,
    dailyProfiles: 5,
    bytes: 200,
    panels: {
      ...panel,
      visitors: [
        { ...row('2026-11-17', 8), profiles: 2 },
        { ...row('2026-11-18', 12), profiles: 3 },
      ],
      referring_sites: [
        { ...row('example.org', 8), profiles: 3 },
        { ...row('t.co', 6), profiles: 2 },
        row('polradar.fr', 4),
        row('WWW.POLRADAR.FR', 1),
        row('(référent non retenu)', 1),
      ],
    },
  };
  data.firstDate = '2026-11-17';
  await statsFixture(page, data);
  await expect(page.locator('#metrics article').first()).toContainText(
    'Visiteurs uniques',
  );
  await expect(
    page.locator('#metrics article').first().locator('strong'),
  ).toHaveText('5');
  await expect(page.locator('#metrics article').first()).toContainText(
    'Cumul des uniques journaliers',
  );
  await expect(
    page.locator('#metrics article').nth(2).locator('strong'),
  ).toHaveText('2');
  await expect(page.locator('#daily-title')).toHaveText(
    'Visiteurs uniques par jour',
  );
  await expect(page.locator('#daily-chart strong')).toHaveText(['2', '3']);
  await expect(page.locator('#coverage')).toHaveText(
    'Du 17/11/2026 au 18/11/2026',
  );
  await expect(page.locator('#referral-summary')).toHaveText(
    'Du 17/11/2026 au 18/11/2026 · 2 domaines externes recensés',
  );
  await expect(page.locator('#referral-table thead')).toContainText(
    'Uniques cumulés',
  );
  await expect(page.locator('#referral-table tbody tr')).toHaveCount(2);
  await expect(
    page.locator('#referral-table tbody tr').first().locator('td'),
  ).toHaveText(['8', '3']);
  await expect(page.locator('#referral-table')).not.toContainText(
    'polradar.fr',
  );
  await page.locator('#referral-other summary').click();
  await expect(page.locator('#referral-other')).toContainText(
    'WWW.POLRADAR.FR',
  );
  await page.locator('#daily-metric').selectOption('hits');
  await expect(page.locator('#daily-title')).toHaveText('Requêtes par jour');
  await expect(page.locator('#daily-chart strong')).toHaveText(['8', '12']);
});

test('tous les sites référents du relevé sont consultables au-delà des vingt premières lignes', async ({
  page,
}) => {
  const data = structuredClone(fixture);
  data.all = {
    ...view,
    requests: 35,
    dailyProfiles: 4,
    panels: {
      ...panel,
      visitors: [{ ...row('2026-11-18', 35), profiles: 4 }],
      referring_sites: Array.from({ length: 35 }, (_, i) =>
        row(`site${i}.example.org`, 1),
      ),
    },
  };
  await statsFixture(page, data);
  await expect(
    page.locator('#metrics article').first().locator('strong'),
  ).toHaveText('4');
  await expect(page.locator('#referral-table tbody tr')).toHaveCount(20);
  await page.locator('#referral-more').click();
  await expect(page.locator('#referral-table tbody tr')).toHaveCount(35);
  await expect(page.locator('#referral-more')).toBeHidden();
  await page.locator('#scope').selectOption('withoutKnownBots');
  await expect(page.locator('#referral-table')).toContainText(
    'Aucun site externe recensé',
  );
  await expect(
    page.locator('#metrics article').first().locator('strong'),
  ).toHaveText('0');
});

test('un cumul incohérent ou une date dupliquée ne produit pas un nombre de visiteurs de remplacement', async ({
  page,
}) => {
  for (const kind of ['total', 'duplicate']) {
    const data = structuredClone(fixture);
    if (kind === 'total') data.all.dailyProfiles = 2;
    else data.all.panels.visitors.push(data.all.panels.visitors[0]);
    await statsFixture(page, data);
    await expect(page.locator('#report')).toBeHidden();
    await expect(page.locator('#feedback')).toContainText(
      kind === 'total'
        ? 'Total quotidien incohérent'
        : 'Dates quotidiennes incohérentes',
    );
    await expect(page.locator('#metrics')).toBeEmpty();
    await page.unroute('**/stats-qa/**');
  }
});

test('365 jours glissants sur mobile, avec zéros observés, jours sans donnée et archives séparées', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date('2026-11-17T23:15:00Z'));
  const cspErrors: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy'))
      cspErrors.push(message.text());
  });
  await statsFixture(page, {
    ...fixture,
    generatedAt: '2026-11-17T23:08:00Z',
    history,
  });
  const today = page.getByRole('region', { name: 'Aujourd’hui' });
  await expect(today.locator('strong')).toHaveText(['1', '12', '100 octets']);
  await expect(today.locator('#today-note')).toHaveText(
    'Journée en cours · heure de Paris',
  );
  await expect(page.locator('#coverage')).toHaveText(
    '365 jours · Du 19/11/2025 au 18/11/2026',
  );
  await expect(page.locator('#history-coverage')).toContainText(
    '2 jours observés sur 365',
  );
  await expect(page.locator('#metrics strong')).toHaveText([
    '8',
    '32',
    '500 octets',
  ]);
  await expect(page.locator('#referral-summary')).toContainText(
    'Journaux disponibles · Le 18/11/2026',
  );
  await expect(page.locator('#raw-period')).toHaveText('Le 18/11/2026');
  await expect(page.locator('.annual-plot')).toBeVisible();
  await expect(page.locator('.annual-observed')).toHaveCount(2);
  await expect(page.locator('.annual-observed').last()).toHaveAttribute(
    'x',
    '364',
  );

  const daySummary = page.locator('#daily-details summary');
  await daySummary.focus();
  await daySummary.press('Enter');
  await expect(
    page.locator('#daily-values tbody tr').first().locator('td'),
  ).toHaveText(['1', '12', '100 octets']);
  await expect(
    page.locator('#daily-values tbody tr').nth(1).locator('td'),
  ).toHaveText('Sans donnée');
  await page.locator('#scope').selectOption('withoutKnownBots');
  await expect(today.locator('strong')).toHaveText(['0', '0', '0 octets']);
  await expect(page.locator('#metrics strong')).toHaveText([
    '3',
    '9',
    '180 octets',
  ]);
  await expect(page.locator('.annual-zero')).toHaveCount(1);
  await expect(
    page.locator('#daily-values tbody tr').first().locator('td'),
  ).toHaveText(['0', '0', '0 octets']);
  await page.locator('#daily-month').selectOption('2026-03');
  await expect(
    page
      .locator('#daily-values tbody tr')
      .filter({ hasText: '29/03/2026' })
      .locator('td'),
  ).toHaveText(['3', '9', '180 octets']);
  await page.locator('#daily-metric').selectOption('hits');
  await expect(page.locator('#daily-title')).toHaveText('Requêtes par jour');
  await expect(page.locator('#daily-month')).toHaveValue('2026-03');

  const archiveLink = page.getByRole('link', { name: 'Archives d’audience' });
  await archiveLink.focus();
  await archiveLink.press('Enter');
  await expect(page.locator('#archives-title')).toBeFocused();
  const archive = page.locator('#archive-details summary');
  await archive.focus();
  await archive.press('Enter');
  await expect(page.locator('#archive-month')).toHaveValue('2025-11');
  await page.locator('#archive-month').selectOption('2025-10');
  await expect(
    page.locator('#archive-values tbody tr').locator('td'),
  ).toHaveText(['8', '37', '740 octets']);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  expect(cspErrors).toEqual([]);
});

test('les cartes du jour expirent à minuit à Paris, même si le rapport reste ouvert', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-11-18T22:59:25Z') });
  await page.clock.pauseAt(new Date('2026-11-18T22:59:30Z'));
  await statsFixture(page, {
    ...fixture,
    generatedAt: '2026-11-18T21:59:00Z',
    history,
  });
  await expect(page.locator('#today-metrics strong')).toHaveText([
    '1',
    '12',
    '100 octets',
  ]);
  await expect(page.locator('#today-note')).toContainText(
    'Dernier relevé disponible',
  );
  await page.clock.runFor(61000);
  await expect(page.locator('#today-metrics strong')).toHaveText([
    'Indisponible',
    'Indisponible',
    'Indisponible',
  ]);
  await expect(page.locator('#today-note')).toHaveText(
    'Aucun relevé pour aujourd’hui',
  );
  await expect(page.locator('#metrics strong')).toHaveText([
    '8',
    '32',
    '500 octets',
  ]);
});

test('les anciennes journées restent accessibles durant une période active sans journal', async ({
  page,
}) => {
  await statsFixture(page, {
    schemaVersion: 1,
    status: 'waiting',
    generatedAt: new Date().toISOString(),
    all: null,
    withoutKnownBots: null,
    history: { ...history, days: [] },
  });
  await expect(page.locator('#metrics strong')).toHaveText([
    'Indisponible',
    'Indisponible',
    'Indisponible',
  ]);
  await expect(page.locator('#referents')).toBeHidden();
  await expect(page.locator('#raw-heading')).toBeHidden();
  await expect(page.locator('#archives')).toBeVisible();
  await page.locator('#archive-details summary').click();
  await expect(page.locator('#archive-values time')).toHaveText('18/11/2025');
});

test('une observation située dans la mauvaise période est refusée', async ({
  page,
}) => {
  await statsFixture(page, {
    ...fixture,
    history: { ...history, archived: [...history.archived, history.days[0]] },
  });
  await expect(page.locator('#feedback')).toContainText(
    'Observation annuelle ou archivée invalide',
  );
  await expect(page.locator('#report')).toBeHidden();
});

async function statsFixture(
  page: import('@playwright/test').Page,
  data:
    | (typeof fixture & { history?: typeof history })
    | {
        schemaVersion: number;
        status: 'waiting';
        generatedAt: string;
        all: null;
        withoutKnownBots: null;
        history: typeof history;
      },
) {
  await page.route('**/stats-qa/**', async (route) => {
    const file =
      new URL(route.request().url()).pathname.split('/').at(-1) || 'index.html';
    if (file === 'report.json')
      return route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify(data),
      });
    if (!['index.html', 'viewer.mjs', 'viewer.css'].includes(file))
      return route.abort();
    return route.fulfill({
      headers: { 'Content-Security-Policy': policy },
      contentType: file.endsWith('.mjs')
        ? 'text/javascript'
        : file.endsWith('.css')
          ? 'text/css'
          : 'text/html',
      body: await readFile(
        new URL(`../../deploy/goaccess/${file}`, import.meta.url),
        'utf8',
      ),
    });
  });
  await page.goto('/stats-qa/');
}

test('le lien Rapport GoAccess ouvre le détail privé et paginé sous CSP stricte', async ({
  page,
}) => {
  const erreurs: string[] = [];
  page.on('pageerror', (err) => erreurs.push(err.message));
  const requests = Array.from({ length: 31 }, (_, i) =>
    row(i ? '/page-' + i : '/<img src=x onerror=alert(1)>', 12),
  );
  const data = {
    ...fixture,
    all: {
      ...fixture.all,
      panels: {
        ...panel,
        requests,
        static_requests: [row('/polradar.css', 2)],
      },
    },
    withoutKnownBots: {
      ...fixture.withoutKnownBots,
      panels: { ...fixture.withoutKnownBots.panels, static_requests: [] },
    },
  };
  let disponible = false;
  await page.route('**/stats-qa/**', async (route) => {
    const file =
      new URL(route.request().url()).pathname.split('/').at(-1) || 'index.html';
    if (file === 'report.json') return route.fulfill({ json: data });
    if (file === 'google.html' || (file === 'goaccess.html' && !disponible))
      return route.fulfill({ status: 404, contentType: 'text/html' });
    if (
      !['index.html', 'goaccess.html', 'viewer.css', 'viewer.mjs'].includes(
        file,
      )
    )
      return route.abort();
    const type = file.endsWith('.mjs')
      ? 'text/javascript'
      : file.endsWith('.css')
        ? 'text/css'
        : 'text/html';
    return route.fulfill({
      contentType: type,
      headers: { 'Content-Security-Policy': policy },
      body:
        route.request().method() === 'HEAD'
          ? ''
          : await readFile(
              new URL('../../deploy/goaccess/' + file, import.meta.url),
              'utf8',
            ),
    });
  });
  await page.setViewportSize({ width: 320, height: 900 });
  const denied = page.waitForResponse(
    (response) =>
      response.request().method() === 'HEAD' &&
      response.url().endsWith('/goaccess.html') &&
      response.status() === 404,
  );
  await page.goto('/stats-qa/');
  await denied;
  const lien = page.getByRole('link', { name: 'Rapport GoAccess' });
  await expect(lien).toHaveCount(0);
  disponible = true;
  await page.reload();
  await expect(lien).toHaveAttribute('href', 'goaccess.html');
  await page.getByLabel('Trafic affiché').focus();
  await page.keyboard.press('Tab');
  await expect(lien).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/stats-qa\/goaccess\.html$/);
  await expect(
    page.getByRole('heading', { name: 'Rapport GoAccess' }),
  ).toBeVisible();
  await expect(page.locator('#goaccess-count')).toHaveText(
    'Entrées 1 à 30 sur 31',
  );
  await expect(page.getByRole('rowheader').first()).toHaveText(
    '/<img src=x onerror=alert(1)>',
  );
  await expect(page.locator('img[src=x]')).toHaveCount(0);
  const suivant = page.getByRole('button', { name: 'Suivant' });
  await suivant.press('Enter');
  await expect(suivant).toBeFocused();
  await expect(suivant).toBeDisabled();
  await expect(page.getByRole('rowheader')).toHaveText('/page-30');
  await page.getByLabel('Rubrique').selectOption('static_requests');
  await expect(page.getByRole('rowheader')).toHaveText('/polradar.css');
  await page.getByLabel('Trafic affiché').selectOption('withoutKnownBots');
  await expect(page.locator('#goaccess-count')).toHaveText(
    'Aucune observation dans ce filtre.',
  );
  for (const width of [320, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.getByRole('link', { name: 'Audience' }).click();
  await expect(lien).toBeVisible();
  expect(erreurs).toEqual([]);
});
