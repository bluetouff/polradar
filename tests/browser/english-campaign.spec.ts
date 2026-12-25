import { expect, test } from '@playwright/test';

test('English funding diagrams retain the published shares and keyboard source links', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/funding/#carte=philippe-effort');
  const diagram = page.locator('[data-financing-map="philippe-effort"]');
  await expect(diagram).toBeVisible();
  await expect(diagram.getByRole('heading', { level: 2 })).toHaveText(
    'Sources of the planned fiscal adjustment',
  );
  const link = diagram.locator('.flow-mobile a[data-flow-node]').first();
  await link.focus();
  await expect(link).toBeFocused();
  const selection = await link.getAttribute('data-flow-reading');
  expect(selection).toContain('%');
  await link.press('Enter');
  await expect(diagram.locator('.finance-source')).toHaveAttribute('open', '');
  await expect(diagram.locator('[data-flow-selection]')).toHaveText(selection!);
});

test('an overseas event keeps its source, Paris time and dated deep link in English', async ({
  page,
  request,
}) => {
  const events = await (await request.get('/api/agenda.json')).json();
  const record = events.events.find(
    ({ id }: { id: string }) => id === 'melenchon-meeting-robert-1213',
  );
  const response = await page.goto('/en/campaign-agenda/#' + record.id);
  expect(response?.ok()).toBe(true);
  const event = page.locator('#' + record.id);
  await expect(event.getByRole('heading')).toContainText('Martinique');
  await expect(event.locator('.agenda-note')).toContainText(
    '17:00 in Martinique',
  );
  await expect(event.locator('.agenda-note')).toContainText('22:00 in Paris');
  await event.locator('summary').press('Enter');
  await expect(event.locator('.agenda-source a').first()).toHaveAttribute(
    'href',
    /^https:/,
  );
  await expect(page.locator('#agenda-status')).toContainText('events');
});

test('debate keyword results link to the same reviewed English record as the export', async ({
  page,
  request,
}) => {
  const presentation = await (
    await request.get('/api/presentations-en.json')
  ).json();
  const policy = presentation.policies.find(
    ({ id }: { id: string }) => id === 'zemmour-equilibre-budgetaire-2032',
  );
  expect(policy.detailUrl).toBe(
    '/en/records/zemmour-equilibre-budgetaire-2032/',
  );
  await page.goto('/en/debates/');
  await page.getByRole('searchbox', { name: 'Keyword' }).fill(policy.title);
  await expect(page.locator('#debate-count')).toContainText('sourced passage');
  const result = page
    .locator('.debate-row:visible')
    .getByRole('link', {
      name: policy.title,
      exact: true,
    })
    .first();
  await expect(result).toHaveAttribute('href', policy.detailUrl);
  await result.click();
  await expect(page.locator('[data-policy-version]')).toHaveAttribute(
    'data-policy-version',
    policy.versionId,
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    policy.title,
  );
});

test('prediction market filtering reports English state and retains original data', async ({
  page,
  request,
}) => {
  const snapshot = await (
    await request.get('/api/marches-predictifs.json')
  ).json();
  await page.goto('/en/prediction-markets/');
  const first = snapshot.providers[0];
  const board = page.locator(`[data-provider="${first.id}"]`);
  await expect(board.locator('time').first()).toHaveAttribute(
    'datetime',
    first.observedAt,
  );
  await page.getByRole('combobox', { name: 'Exchange' }).selectOption(first.id);
  await expect(page.locator('.market-board:visible')).toHaveCount(1);
  await page
    .getByRole('searchbox', { name: 'Find a contract' })
    .fill('No such candidate 2027');
  await expect(page.getByRole('status')).toHaveText('0 matching contracts');
});

test('campaign timeline and its export agree on a sourced, dated entry', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/presentations-en.json')).json();
  const entry = data.campaignEvents.find(
    ({ id }: { id: string }) => id === 'bfm-business-fnaim-20261208',
  );
  expect(entry.description).toContain(
    'construction, home ownership, renting and renovation',
  );
  await page.goto(entry.url);
  const card = page.locator('#' + entry.id);
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading')).toHaveText(entry.title);
  await expect(card.locator('article p')).toHaveText(entry.description);
  await expect(card.locator('time')).toHaveAttribute('datetime', entry.date);
  await card.locator('summary').press('Enter');
  await expect(card.locator('[data-source-id]')).toHaveCount(
    entry.sources.length,
  );
});

test('English evidence comparisons preserve the French anchors and numeric units', async ({
  page,
}) => {
  await page.goto('/en/policy-comparisons/#retraites-age-depart');
  const panel = page.locator('#retraites-age-depart');
  await expect(panel.getByRole('heading', { level: 2 })).toHaveText(
    'Target retirement age',
  );
  await expect(panel.getByRole('img')).toHaveAccessibleName(
    /Target retirement age in years/,
  );
  const choices = page.getByRole('combobox', { name: 'Topic to compare' });
  await choices.selectOption('travail-salaire-minimum');
  await expect(
    page.locator('#travail-salaire-minimum').getByRole('heading', { level: 2 }),
  ).toHaveText('Minimum wage · rates and rules');
});

test('economic checks link a translated claim to the original passage and figures', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/presentations-en.json')).json();
  const row = data.economicStatements.find(
    ({ id }: { id: string }) => id === 'farandou-chomage-t3-2026',
  );
  expect(row).toMatchObject({
    claimed: '8.2',
    observed: '8.2',
    title: 'Unemployment in the third quarter of 2026',
    result: { label: 'Matches', delta: '0.0' },
  });
  await page.goto(row.url);
  const claim = page.locator('#' + row.id);
  await expect(claim.getByRole('heading', { level: 2 })).toHaveText(row.title);
  await expect(claim.locator('blockquote').first()).toContainText(row.quote);
  await claim.locator('summary').press('Enter');
  await expect(claim.locator('blockquote[lang="fr"]')).toContainText(
    row.originalQuote,
  );
});

test.describe('bilingual navigation and no-script access', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 740 } });

  test('public pages remain readable on mobile and point to their French equivalent', async ({
    page,
  }) => {
    for (const [en, fr, title] of [
      ['/en/funding/', '/financements/', 'Funding diagrams'],
      ['/en/campaign-agenda/', '/agenda/', 'Campaign agenda'],
      ['/en/prediction-markets/', '/marches-predictifs/', 'Prediction markets'],
      [
        '/en/digital/law/',
        '/numerique/ce-qui-changerait/',
        'Who can use encryption?',
      ],
      ['/en/legal/', '/mentions/', 'Legal notice'],
      ['/en/privacy/', '/mentions/confidentialite/', 'Privacy policy'],
      ['/en/licences/', '/licences/', 'Licences and reuse'],
      [
        '/en/mcp/documentation/',
        '/mcp/documentation/',
        'Using Polradar with an MCP client',
      ],
      ['/en/photo-credits/', '/credits-photos/', 'Photo credits'],
    ]) {
      expect((await page.goto(en))?.ok()).toBe(true);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page.locator('a.language-switch')).toHaveAttribute(
        'href',
        fr,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
    await page.goto('/en/digital/law/');
    await expect(
      page.getByRole('heading', { name: 'Current law', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { name: 'Proposed changes', exact: true }),
    ).toBeVisible();
    await page.locator('a.language-switch').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr/en/digital/law/');
  });
});

test('the English API and press guides link to each other and keep the original contract', async ({
  page,
  request,
}) => {
  await page.goto('/presse/');
  await page.locator('main a[hreflang="en"]').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Press and media partnerships',
  );
  await expect(page.locator('.press-lead-copy > p')).toContainText(
    'Olivier Laurelli (@bluetouff)',
  );
  await expect(
    page.getByRole('link', { name: '@bluetouff', exact: true }),
  ).toHaveAttribute('href', 'https://x.com/bluetouff');
  const mediaKit = await request.get('/en/press/media-kit.txt');
  expect(mediaKit.ok()).toBe(true);
  const mediaKitText = await mediaKit.text();
  expect(mediaKitText).toContain('POLRADAR · MEDIA KIT');
  expect(mediaKitText).toContain('Olivier Laurelli (@bluetouff)');
  await page.getByRole('link', { name: 'Access the data' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Polradar public REST API',
  );
  await expect(
    page.getByRole('heading', { name: 'Ask about pension reform in English' }),
  ).toBeVisible();
  expect(await page.locator('.dev-example code').innerText()).toContain(
    '"language":"en"',
  );
  await page
    .getByRole('link', { name: 'Try this question on Polradar' })
    .click();
  await expect(page.locator('#en-question')).toHaveValue('Pension reform');
});

test('the topic and proposal directories support bilingual browsing without JavaScript', async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  });
  try {
    await page.goto('/en/topics/');
    await page.getByRole('link', { name: /^Pensions Retirement age/ }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Pensions',
    );
    await page.getByRole('link', { name: 'Next page' }).first().press('Enter');
    await expect(page).toHaveURL(
      /\/en\/topics\/pensions\/page\/2\/#resultats$/,
    );
    await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
      'href',
      'https://polradar.fr/themes/retraites/page/2/',
    );
    await expect(page.locator('.en-policy h3').first()).toHaveAttribute(
      'lang',
      'en',
    );
    await page.goto('/en/proposals/');
    await expect(
      page
        .getByRole('link', { name: '2022 policy archive', exact: true })
        .first(),
    ).toBeVisible();
  } finally {
    await page.close();
  }
});

test('source checks and filters are available in English', async ({ page }) => {
  await page.goto('/en/source-watch/');
  await expect(
    page.getByRole('heading', { name: 'Programme source checks' }),
  ).toBeVisible();
  await page
    .getByRole('searchbox', { name: 'Search', exact: true })
    .fill('not-a-listed-source.example');
  await expect(page.getByText('No sources match these filters.')).toBeVisible();
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.getByText('No sources match these filters.')).toBeHidden();
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/veille/',
  );
});

test('the political atlas keeps the published party scores and shows English labels', async ({
  page,
  request,
}) => {
  const { parties } = await (await request.get('/api/echiquier.json')).json();
  await page.goto('/en/political-atlas/');
  const party = parties[0];
  const row = page.locator('#parti-' + party.party_id);
  await row.getByRole('link').press('Enter');
  await expect(page.locator('[data-party-selection]')).toContainText(
    'European integration',
  );
  await expect(row.getByRole('cell').first()).toHaveText(
    Number(party.lrecon).toFixed(1),
  );
  await page.getByRole('radio', { name: 'European integration' }).check();
  await expect(page).toHaveURL(/axe=europe/);
});

test('English document facets and Ask Polradar link back to the matching French routes', async ({
  page,
}) => {
  await page.goto('/en/documents/');
  await page.getByText('Topics', { exact: true }).first().press('Enter');
  await page
    .locator('.document-facets')
    .getByRole('link', { name: /^Pensions / })
    .click();
  await expect(page).toHaveURL(/\/en\/documents\/topics\/retraites\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Documents · Pensions',
  );
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/documents/themes/retraites/',
  );
  await page.goto('/en/ask/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Ask Polradar',
  );
  await expect(
    page.getByRole('button', { name: 'Get an answer' }),
  ).toBeVisible();
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/demander/',
  );
});

test('the English dossier export, record and journal refer to the same source versions', async ({
  page,
  request,
}) => {
  const exportResponse = await request.get('/api/presentations-en.json');
  expect(exportResponse.ok()).toBe(true);
  const edition = await exportResponse.json();
  const dossier = edition.policyDossiers.find(
    ({ id }: { id: string }) => id === 'lisnard-campagne-2027-travail',
  );
  expect(dossier.review).toBe('editorial');
  await page.goto(dossier.url);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Labour Code and employment',
  );
  await expect(page.locator('.version-list p').first()).toHaveAttribute(
    'lang',
    'en',
  );
  const current = edition.policies.find(
    ({ versionId }: { versionId: string }) =>
      dossier.recordVersions.includes(versionId),
  );
  await page.goto(current.detailUrl);
  await expect(page.locator('[data-policy-version]')).toHaveAttribute(
    'data-policy-version',
    current.versionId,
  );
  await expect(
    page.getByRole('link', { name: 'See the related dossier' }),
  ).toHaveAttribute('href', dossier.url);

  await page.goto(
    '/en/history/#comparaison-historique?mesure=lisnard-age-legal-retraite-65-ans',
  );
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Policy record history',
  );
  await expect(page.locator('#history-result .version-strip')).toBeVisible();
  await expect(
    page.locator('#history-result .version-strip p[lang="en"]').first(),
  ).toBeVisible();
  await expect(
    page.locator('#history-result a[hreflang="fr"]').first(),
  ).toHaveAttribute('href', /\/mesures\/lisnard-age-legal-retraite-65-ans\//);
});
