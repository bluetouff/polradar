import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 320, height: 740 } });
test('English source and policy labels retain the original edition values', async ({
  page,
}) => {
  await page.goto('/en/documents/coverage/');
  const filter = page.locator('select[name="edition"]');
  await expect(filter).toBeVisible();
  await expect(filter.locator('option[lang="fr"]')).toHaveCount(0);
  const option = filter.locator('option[lang="en"]').first();
  const key = await option.getAttribute('value');
  expect(key).toBeTruthy();
  await filter.selectOption(key!);
  await expect(filter).toHaveValue(key!);
  await expect(page.locator('.matrix-summary')).not.toBeEmpty();
  await page.goto('/en/candidates/melenchon/');
  await expect(page.locator('#programme-review a[lang="fr"]')).toHaveCount(0);
  await expect(page.locator('#programme-review')).toContainText(
    'Chapter 1 · Environmental planning',
  );
  await expect(
    page.getByRole('heading', { name: 'Votes and campaign events' }),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
test('related evidence and dated law are readable without scripts', async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 740 },
  });
  try {
    await page.goto('/en/questions/retraites-conditions-depart/');
    const toggle = page.locator('#candidate-delmur > summary');
    await toggle.press('Enter');
    await expect(toggle).toBeFocused();
    const item = page.locator(
      '#delmur-autoriser-poursuite-activite-sans-age-limite-v1',
    );
    await expect(item).toContainText('required contribution period');
    await page.goto('/en/records/attal-csg-salaires/');
    const group = page.locator('#preuve-question-proposition');
    await group.locator('> summary').press('Enter');
    await expect(
      group.locator('a[href="/en/questions/fiscalite-csg-salaires/"]'),
    ).toBeVisible();
    await page.goto('/en/questions/sante-aide-a-mourir/');
    await expect(page.locator('#suivi-documentaire')).toContainText(
      'French National Authority for Health',
    );
    await expect(
      page.locator('#suivi-documentaire time[datetime="2026-11-18"]'),
    ).toBeVisible();
    await page.goto('/en/records/tondelier-institutions-outils-chiffres/');
    await expect(
      page
        .locator('.measure-legal a[href="/en/digital/law/#law-current"]')
        .first(),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await page.close();
  }
});
test('English local modules preserve the map boundaries, unavailable values and municipal focus', async ({
  page,
}) => {
  await page.goto('/en/questions/sante-installation-medecins/');
  const selector = page.getByRole('combobox', { name: 'Look up a department' });
  await selector.selectOption('28');
  await expect(page.locator('#department-value [data-apl-number]')).toHaveText(
    '2.36',
  );
  await expect(
    page.locator('#department-value [data-apl-class]'),
  ).toContainText('Below 3', { ignoreCase: true });
  await selector.selectOption('976');
  await expect(page.locator('#department-value')).toContainText(
    'No observation for this department',
  );
  await expect(
    page.locator('#department-value [data-apl-number]'),
  ).toBeHidden();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto('/en/questions/logement-obligations-parc-social/');
  const lookup = page.locator('[data-sru-summary]');
  await expect(lookup.locator('[data-sru-rate]')).toHaveText('23.21%');
  await expect(lookup.locator('[data-sru-status]')).toHaveText('Below target');
  const field = lookup.getByRole('searchbox');
  await field.fill('97120');
  await field.press('Enter');
  await expect(lookup.locator('[data-place]')).toBeFocused();
  await expect(lookup.locator('[data-sru-rate]')).toHaveText('121.87%');
  await expect(lookup.locator('[data-sru-status]')).toHaveText('Above target');
  await expect(lookup.locator('[data-sru-end]')).toHaveText('125%');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
test('the English payslip uses the existing calculator and links to the English Studio', async ({
  page,
}) => {
  await page.goto('/en/questions/fiscalite-csg-salaires/');
  await expect(page.locator('#glucksmann-csg-salaires-v2')).toContainText(
    '€2,000 net pay',
  );
  await expect(page.locator('#salary-total')).toHaveText('€180.78');
  await page.locator('#salary-gross').fill('3000');
  await page.locator('#salary-gross').press('Enter');
  await expect(page.locator('#salary-total')).toHaveText('€271.17');
  await expect(
    page.locator('img[src="/en/studio/assets/fiscalite-csg.svg"]'),
  ).toHaveCount(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
test('English install, credits, RSS and retirement downloads stay in English', async ({
  page,
  request,
}) => {
  await page.goto('/en/briefs/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    'href',
    '/en/manifest.json',
  );
  expect(await (await request.get('/en/manifest.json')).json()).toMatchObject({
    lang: 'en',
    start_url: '/en/',
    scope: '/en/',
  });
  await expect(
    page.locator('main a[href="/en/briefs/rss.xml"]').first(),
  ).toBeVisible();
  await page.goto('/en/candidates/');
  await expect(page.locator('.registry-legend a')).toHaveAttribute(
    'href',
    '/en/photo-credits/',
  );
  await page.goto('/en/compare/retirement-cohorts/1962/');
  await expect(page.locator('a.retirement-download')).toHaveAttribute(
    'href',
    '/en/studio/assets/retraites-1962.svg',
  );
});

test('English presentations cover every public version and historical field', async ({
  request,
}) => {
  const corpus = await request.get('/api/corpus.json');
  const { versions }: { versions: { id: string }[] } = await corpus.json();
  await corpus.dispose();
  const response = await request.get('/api/presentations-en.json');
  const {
    policies,
    historyFields,
  }: {
    policies: { versionId: string; review: string }[];
    historyFields: Record<
      string,
      Record<string, { lang: string; text: string }>
    >;
  } = await response.json();
  const translated = new Set(
    policies
      .filter(({ review }) => review === 'editorial')
      .map(({ versionId }) => versionId),
  );
  expect(
    versions.map(({ id }) => id).filter((id) => !translated.has(id)),
  ).toEqual([]);
  expect(policies).toHaveLength(versions.length);
  const missing = Object.entries(historyFields).flatMap(([version, fields]) =>
    Object.entries(fields)
      .filter(([key, field]) => key !== 'partyAuthor' && field.lang !== 'en')
      .map(([key]) => [version, key]),
  );
  expect(missing).toEqual([]);
  const booklet = historyFields['polony-orienter-epargne-fonds-souverain-v3'];
  const rally = historyFields['polony-orienter-epargne-fonds-souverain-v4'];
  expect(booklet.timing.text).toContain('Jobs target for 2040');
  expect(booklet.amounts.text).toContain('27,000,000,000');
  expect(booklet.amounts.text).not.toContain('40,000,000,000');
  expect(rally.timing.text).toContain('2037');
  expect(rally.amounts.text).toContain('27,000,000,000');
  expect(rally.amounts.text).toContain('40,000,000,000');
  const previous = historyFields['attal-csg-salaires-v3'];
  const revised = historyFields['attal-csg-salaires-v4'];
  expect(previous.timing.text).toContain('early 2027');
  expect(previous.amounts.text).toContain('250 €');
  expect(previous.amounts.text).toContain('9 December 2026');
  expect(revised.timing.text).toContain('summer 2027');
  expect(revised.amounts.text).toContain('€3,000');
  expect(revised.amounts.text).not.toContain('250 €');
});

test('English policy headings and source references retain the French originals without scripts', async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 740 },
  });
  try {
    await page.goto('/en/candidates/philippe/');
    await expect(
      page.locator(
        '#programme-review a[title="Proposition phare 1 · Retraite à 65 ans et 45 annuités"]',
      ),
    ).toContainText('45 years of contributions');

    await page.goto('/en/records/roussel-interdire-vente-hlm/');
    const note = page
      .locator('[data-reading-note][lang="en"]')
      .filter({
        hasText: 'Social housing stock · Sales · p. 15',
      })
      .first();
    await expect(note).toBeVisible();
    const reference = page
      .locator('details')
      .filter({ hasText: 'Parc HLM · Cessions · p. 15' });
    const toggle = reference.locator('summary');
    await toggle.press('Enter');
    await expect(toggle).toBeFocused();
    await expect(reference.locator('[lang="fr"]')).toHaveText(
      'Parc HLM · Cessions · p. 15',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await page.close();
  }
});
