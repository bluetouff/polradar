import { expect, test } from '@playwright/test';

test('English parliamentary search finds a pension reform vote and keeps the filters', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/votes/');
  await page
    .getByRole('link', { name: 'Search parliamentary records' })
    .click();
  await page.getByLabel('Topic or record ID').fill('pension reform');
  await page
    .getByRole('button', { name: 'Search', exact: true })
    .press('Enter');
  await expect(page.getByRole('status')).toContainText(/\d+ results?/);
  const records = page.locator('[data-act-list] article');
  await expect(records.first()).toBeVisible();
  await expect(
    records.first().getByRole('link', { name: 'Official record' }),
  ).toHaveAttribute('href', /^https:\/\//);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await expect(page.getByLabel('Topic or record ID')).toHaveValue(
    'pension reform',
  );
  await expect(page.getByRole('status')).toContainText(/\d+ results?/);
});

test('English registers keep pagination, reciprocal links and official records without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/votes/register/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'National Assembly roll-call register',
    );
    await page.getByRole('link', { name: 'Next page' }).click();
    await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
      'href',
      'https://polradar.fr/votes/registre/2/',
    );
    await page
      .getByRole('link', { name: 'Senate and European Parliament roll calls' })
      .click();
    await page.getByRole('link', { name: '21 October 2026' }).click();
    await expect(
      page
        .locator('.parl-card')
        .first()
        .getByRole('link', { name: 'Item in the minutes' }),
    ).toHaveAttribute(
      'href',
      'https://data.europarl.europa.eu/eli/dl/doc/PV-10-2026-10-21-RCV-ITM-136',
    );
    await page.goto('/en/votes/senate-documents/propositions-de-loi/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Members’ bills',
    );
    await expect(
      page.locator('.parl-card h2[lang="en"]').first(),
    ).toBeVisible();
    await page
      .getByText('Original French title', { exact: true })
      .first()
      .click();
    await expect(
      page.locator('.parl-card details[open] [lang="fr"]').first(),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('An archived English Radar edition preserves the French source and checksum', async ({
  page,
}) => {
  await page.goto('/en/radar/editions/');
  const first = page.locator('[data-archive-at] a').first();
  if ((await first.count()) === 0) {
    await expect(
      page.getByText('No earlier Radar edition has been verified', {
        exact: false,
      }),
    ).toBeVisible();
    return;
  }
  await first.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Data as of',
  );
  const french = await page
    .locator('head link[hreflang="fr"]')
    .getAttribute('href');
  expect(french).toMatch(
    /^https:\/\/polradar\.fr\/radar\/editions\/[a-f0-9]{40}\/$/,
  );
  const source = await page
    .getByRole('link', { name: 'Data for this revision (JSON)' })
    .getAttribute('href');
  await page.getByText('Citation and data integrity', { exact: true }).click();
  const sha = await page.locator('.radar-citation code').textContent();
  expect(sha).toMatch(/^[a-f0-9]{64}$/);
  await page.goto(new URL(french!).pathname);
  await expect(
    page.getByRole('link', { name: 'Données de cette révision (JSON)' }),
  ).toHaveAttribute('href', source!);
  await page.getByText('Référence et intégrité', { exact: true }).click();
  await expect(page.locator('.radar-citation code')).toHaveText(sha!);
});

test('Historical polling links show the exact fieldwork and reports in English', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/radar/poll-history/');
  await page.locator('.radar-document-list a').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Polling history',
  );
  const scenario = page.getByLabel('Scenario tested');
  await expect(scenario).toBeEnabled();
  await expect(page.locator('[data-selected]')).toHaveCount(1);
  await expect(
    page
      .locator('[data-selected]')
      .getByRole('link', { name: /Results, page/ })
      .first(),
  ).toHaveAttribute('href', /^https:\/\//);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto('/en/radar/surveys/');
  await page.locator('.radar-document-list a').first().click();
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    /^https:\/\/polradar\.fr\/radar\/enquetes\//,
  );
  await expect(
    page.getByRole('link', { name: 'Results and sources (JSON)' }),
  ).toHaveAttribute('href', '/api/radar/v1.json');
});

test('English notice and daily edition archives reuse the source records and page boundaries', async ({
  page,
}) => {
  await page.goto('/en/polls/notices/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Polling Commission notices',
  );
  await expect(page.locator('.notices article h2 a').first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.commission-des-sondages\.fr\//,
  );
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/sondages/notices/page/2/',
  );
  await page.goto('/en/briefs/');
  await page
    .getByRole('navigation', { name: 'Daily editions' })
    .getByRole('link')
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Campaign briefing for',
  );
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    /^https:\/\/polradar\.fr\/breves\/edition\//,
  );
  await page.goto('/en/briefs/page/2/');
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/breves/page/2/',
  );
});

test('English parliamentary search indexes a reviewed Senate title', async ({
  page,
}) => {
  await page.goto('/en/votes/search/');
  await page.getByLabel('Topic or record ID').fill('all forms of antisemitism');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Resolution under Article 34-1 on combating all forms of antisemitism',
    }),
  ).toBeVisible();
});
