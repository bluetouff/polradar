import { expect, test } from '@playwright/test';
import versions from '../../src/data/versions.json' with { type: 'json' };

const measure = 'philippe-retraites-2';
const historical = versions.filter((version) => version.measureId === measure);
const archived = 'cdaae3bff0fd82a0676242b6123c8b93f0c47aa9';

test('une comparaison par date conserve ses valeurs, sa révision et ses liens à 390 px', async ({
  page,
  request,
}) => {
  const response = await request.get('/build.json');
  const { sourceCommit } = await response.json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/mesures/${measure}/`);
  await page.getByRole('link', { name: 'Comparer à deux dates ↗' }).click();
  await expect(page.getByLabel('Comparer par')).toHaveValue('dates');
  await page.getByLabel('Première date').fill('2026-11-17');
  await page.getByLabel('Deuxième date').fill('2026-11-26');
  const compare = page.getByRole('button', { name: 'Comparer', exact: true });
  await compare.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#history-status')).toContainText(
    'versions 3 et 4',
  );
  const diff = page.locator('.diff-field').filter({
    has: page.getByRole('heading', { name: 'Proposition', exact: true }),
  });
  await expect(diff.locator('.diff-before')).toHaveText(
    historical[2].snapshot.description,
  );
  await expect(diff.locator('.diff-after')).toHaveText(
    historical[3].snapshot.description,
  );
  await expect(
    page.getByRole('link', { name: 'Voir la version 4 ↗' }),
  ).toHaveAttribute('href', `/mesures/${measure}/#version-4`);
  await expect(
    page.getByRole('link', { name: /^Archive de l’édition/ }),
  ).toHaveAttribute(
    'href',
    new RegExp(`site-${sourceCommit}/corpus-v1.tar.gz$`),
  );
  const shared = new URL(page.url());
  expect(shared.search).toBe('');
  expect(new URLSearchParams(shared.hash.split('?')[1]).get('revision')).toBe(
    sourceCommit,
  );
  await page.reload();
  await expect(page.locator('#history-status')).toContainText(
    'versions 3 et 4',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole('link', { name: 'Voir la version 4 ↗' }).click();
  await expect(page.locator('#version-4')).toContainText('Correction');
});

test('une date antérieure au premier enregistrement ne récupère aucune version non datée', async ({
  page,
}) => {
  await page.goto(
    `/historique/?mesure=${measure}&mode=dates&dateAvant=2026-11-16&dateApres=2026-11-17`,
  );
  const result = page.locator('#history-result');
  await expect(
    result.getByText('Aucune version datée à cette date dans cette édition.'),
  ).toBeVisible();
  await expect(
    result.getByText('Date d’enregistrement inconnue pour 1 version.'),
  ).toBeVisible();
  await expect(result.locator('.version-pill')).toHaveText(['V3']);
  await expect(page.locator('#history-status')).toContainText(
    'comparaison reste incomplète',
  );
});

test('une URL rattachée à une ancienne révision mène à l’archive exacte', async ({
  page,
}) => {
  await page.goto(
    `/historique/?mesure=${measure}&mode=dates&dateAvant=2026-11-17&dateApres=2026-11-26&revision=${archived}`,
  );
  await expect(page.locator('#history-status')).toContainText(
    'L’édition demandée diffère',
  );
  await expect(
    page.getByRole('link', { name: /^Archive de l’édition/ }),
  ).toHaveAttribute(
    'href',
    `https://github.com/bluetouff/polradar/releases/download/site-${archived}/corpus-v1.tar.gz`,
  );
  await expect(page.locator('.version-pill')).toHaveCount(0);
  await page.getByRole('button', { name: 'Comparer', exact: true }).click();
  await expect(page.locator('#history-status')).toContainText(
    'versions 3 et 4',
  );
  await page.goto(
    `/historique/?mode=dates&dateAvant=2026-11-17&dateApres=2026-11-26&revision=${archived}`,
  );
  await expect(
    page.getByRole('link', { name: /^Archive de l’édition/ }),
  ).toHaveAttribute('href', new RegExp(`site-${archived}/corpus-v1.tar.gz$`));
});

test('l’historique conserve son journal si l’export ne correspond pas à la page', async ({
  page,
}) => {
  await page.route('**/api/corpus.json', (route) =>
    route.fulfill({ json: { versions: [] } }),
  );
  await page.goto(`/historique/?mesure=${measure}&mode=dates`);
  await expect(page.locator('#history-status')).toContainText(
    'La comparaison des versions n’a pas pu être chargée',
  );
  await expect(page.locator('#history-form')).toBeHidden();
  await expect(
    page.getByRole('heading', { name: 'Journal des modifications' }),
  ).toBeVisible();
});

test('le journal historique reste accessible sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
    viewport: { width: 320, height: 700 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/historique/');
    await expect(page.locator('#history-form')).toBeHidden();
    await expect(
      page.getByRole('heading', {
        name: 'Journal des modifications',
      }),
    ).toBeVisible();
    await expect(page.locator('.version-timeline a').first()).toBeVisible();
  } finally {
    await context.close();
  }
});

test('le journal sépare les modifications de programme des corrections et conserve les preuves', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/historique/#journal-des-fiches');
  const journal = page.locator('#journal-des-fiches');
  const kind = journal.getByLabel('Nature de la modification');
  await kind.focus();
  await kind.selectOption('programme');
  await expect(kind).toBeFocused();
  const entries = journal.locator('[data-page-item]:visible');
  const first = entries.first();
  await expect(first).toHaveAttribute('data-kind', 'programme');
  const programmeEntry = (href: string) =>
    journal.locator('[data-page-item][data-kind="programme"]').filter({
      has: page.locator('a[href="' + href + '"]'),
    });
  const undated = programmeEntry(
    '/mesures/polony-orienter-epargne-fonds-souverain/#version-3',
  );
  await expect(undated).toHaveCount(1);
  await expect(undated.getByText('Document du')).toHaveCount(0);
  await expect(undated.getByText('Relevé le').locator('time')).toHaveAttribute(
    'datetime',
    '2026-12-12',
  );
  await expect(
    undated.locator('.journal-links a[href^="https://"]'),
  ).toHaveAttribute(
    'href',
    'https://www.npolony.fr/projet/mesures/programme-mesures.pdf#page=5',
  );
  const dated = programmeEntry(
    '/mesures/polony-repit-pour-aidants-familiaux/#version-2',
  );
  await expect(dated.getByText('Document du').locator('time')).toHaveAttribute(
    'datetime',
    '2026-12-01',
  );
  await expect(dated.getByText('Relevé le').locator('time')).toHaveAttribute(
    'datetime',
    '2026-12-02',
  );
  await expect(first.getByText('Relevé le')).toBeVisible();
  await expect(first.getByText('Intégré le')).toBeVisible();
  await expect(first.locator('a[href^="https://"]')).toBeVisible();
  await expect(
    first.getByRole('link', { name: /Comparer les versions/ }),
  ).toHaveAttribute('href', /avant=\d+&apres=\d+/);
  await expect(journal.locator('[data-kind="correction"]:visible')).toHaveCount(
    0,
  );
  await expect(page).toHaveURL(/nature=programme/);
  const prices = journal.locator('[data-page-item]').filter({
    has: page.locator(
      'a[href="/mesures/melenchon-prix-planchers-producteurs/#version-2"]',
    ),
  });
  await expect(prices.locator('time[datetime="2026-11-30"]')).toHaveCount(1);
  await expect(
    prices.locator(
      'a[href*="/reponse-de-la-france-insoumise-au-manifeste-pour-garantir-le-droit-a-lalimentation/"]',
    ),
  ).toHaveCount(1);
  await page.reload();
  await expect(kind).toHaveValue('programme');
  await expect(first).toHaveAttribute('data-kind', 'programme');
  await kind.selectOption('correction');
  await expect(first).toHaveAttribute('data-kind', 'correction');
  await expect(journal.locator('[data-kind="programme"]:visible')).toHaveCount(
    0,
  );
});

test('les anciennes sélections réouvrent les bonnes fiches en FR et EN sans paramètres HTTP', async ({
  page,
}) => {
  const first =
    'patriotes-reorienter-le-budget-culturel-vers-les-edifices-menaces';
  const next = 'tondelier-livret-augmenter-budget-culture';
  await page.setViewportSize({ width: 320, height: 700 });
  for (const root of ['/historique/', '/en/history/']) {
    await page.goto(root + '#comparaison-historique?mesure=' + first);
    await expect(page.locator('#history-measure')).toHaveValue(first);
    await expect(
      page.locator('#history-result .version-pill').first(),
    ).toBeVisible();
    await page.goto(root + '#comparaison-historique?mesure=' + next);
    await expect(page.locator('#history-measure')).toHaveValue(next);
    await expect(
      page.locator('#history-result .version-pill').first(),
    ).toBeVisible();
    await page.reload();
    await expect(page.locator('#history-measure')).toHaveValue(next);
    expect(new URL(page.url()).search).toBe('');
  }
});
