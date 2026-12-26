import { expect, test } from '@playwright/test';

test('English campaign accounts use the French edition’s chart values and download', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/argent-des-campagnes/');
    const amounts = await page
      .locator('.account-directory meter')
      .evaluateAll((meters) =>
        meters.map((meter) => [
          meter.getAttribute('value'),
          meter.getAttribute('max'),
        ]),
      );
    expect(amounts).toHaveLength(12);
    await page
      .locator('a[hreflang="en"][href="/en/campaign-finance/"]')
      .first()
      .press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(
      page.getByRole('heading', {
        name: 'Final accounts for the 2022 election',
      }),
    ).toBeVisible();
    expect(
      await page
        .locator('.account-directory meter')
        .evaluateAll((meters) =>
          meters.map((meter) => [
            meter.getAttribute('value'),
            meter.getAttribute('max'),
          ]),
        ),
    ).toEqual(amounts);
    const data = page.getByRole('link', {
      name: 'Download the twelve accounts (CSV)',
    });
    await expect(data).toHaveAttribute(
      'href',
      '/api/comptes-presidentielle-2022-csv.txt',
    );
    const response = await page.request.get(
      '/api/comptes-presidentielle-2022-csv.txt',
    );
    expect(response.ok()).toBe(true);
    expect((await response.text()).trim().split(/\r?\n/)).toHaveLength(13);
    await expect(
      page.getByRole('link', { name: /Original CNCCFP table/ }),
    ).toHaveAttribute('href', /#page=35$/);
    expect(
      await page.locator('html').evaluate((node) => node.scrollWidth),
    ).toBe(320);
  } finally {
    await context.close();
  }
});

test('English Arcom filters preserve measured airtime and missing observations', async ({
  page,
}) => {
  await page.goto('/en/media-airtime/');
  await page.locator('#airtime-month').selectOption('2026-09');
  await page.locator('#airtime-kind').selectOption('television');
  await page.locator('#airtime-candidate').selectOption('retailleau');
  const row = page.locator(
    '.airtime-month:visible .airtime-row[data-service="BFMTV"]',
  );
  await expect(row.locator('.airtime-focus')).toHaveText(
    'Bruno Retailleau · 4 h 56 min 38 s',
  );
  await page.locator('#airtime-candidate').selectOption('branco');
  await expect(row.locator('.airtime-focus')).toHaveText(
    'Juan Branco · Not published',
  );
  await expect(row.locator('[data-segment="0"]')).toHaveAttribute('width', '0');
  await expect(page).toHaveURL(/#.*mois=2026-09.*personnalite=branco/);
  await page.reload();
  await expect(row.locator('.airtime-focus')).toHaveText(
    'Juan Branco · Not published',
  );
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('#airtime-candidate')).toHaveValue('');
});

test('English candidate dossiers link to the same asset declarations and source figures', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/en/candidates/melenchon/');
  await page.getByText('Contents', { exact: true }).press('Enter');
  await page
    .getByRole('navigation', { name: 'In this dossier' })
    .getByRole('link', { name: 'Declared assets' })
    .press('Enter');
  await expect(page).toHaveURL(/\/en\/asset-declarations\/melenchon\/$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Jean-Luc Mélenchon · declared assets',
  );
  const chart = page.getByRole('figure', { name: 'Directly owned property' });
  await expect(chart.getByRole('table')).toContainText('1,370,000');
  await expect(
    page.getByRole('link', { name: /Archived HATVP publication/ }),
  ).toHaveCount(2);
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    /\/patrimoine\/melenchon\/$/,
  );
  expect(await page.locator('html').evaluate((node) => node.scrollWidth)).toBe(
    320,
  );
});

test('English municipality results carry the Insee code through to the local indicators and chart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/en/local-results/');
  const search = page.getByRole('searchbox', {
    name: 'Municipality name or Insee code',
  });
  await search.fill('pointe a pitre');
  await page.getByRole('link', { name: /Pointe-à-Pitre.*97120/ }).click();
  await expect(page).toHaveURL(/#commune=97120$/);
  await expect(page.locator('#commune-name')).toHaveText('Pointe-à-Pitre');
  await expect(
    page
      .locator('[data-commune-round]')
      .nth(1)
      .locator('[data-candidate-votes]')
      .first(),
  ).toHaveText('3,180 votes');
  await page.locator('#commune-territory').click();
  await expect(page).toHaveURL(/\/en\/local-indicators\/#commune=97120$/);
  await expect(page.locator('[data-place]')).toContainText('Pointe-à-Pitre');
  await expect(page.locator('[data-facts]')).toContainText('121.87%');
  await expect(
    page.locator('[data-context-field="participation"]'),
  ).toBeVisible();
  await page.getByText('Embed this chart', { exact: true }).click();
  const embedded = await page.locator('#territory-embed').inputValue();
  expect(embedded).toContain('/en/local-indicators/#commune=97120');
  expect(embedded).toContain('data:image/svg+xml');
  await expect(page.locator('[data-download]')).toHaveAttribute(
    'download',
    'polradar-sru-97120.svg',
  );
  expect(await page.locator('html').evaluate((node) => node.scrollWidth)).toBe(
    320,
  );
});

test('English housing and health records retain their version, figures and source passages', async ({
  page,
}) => {
  const housing = 'roussel-campagne-produire-200000-logements-sociaux-par-an';
  await page.goto(
    '/en/candidates/roussel/policies/housing/#' + housing + '-v2',
  );
  await page
    .locator('#' + housing + '-v2 a[href="/en/records/' + housing + '/"]')
    .click();
  await expect(page.locator('[data-policy-version]')).toHaveAttribute(
    'data-policy-version',
    housing + '-v2',
  );
  await expect(page.getByRole('region', { name: 'Key figures' })).toContainText(
    '200,000 homes per year',
  );
  await expect(page.locator('.en-record-fields')).toContainText(
    '€15 billion a year in state aid for construction',
  );
  await expect(
    page.getByRole('link', { name: 'Read this version in French' }),
  ).toHaveAttribute('href', '/mesures/' + housing + '/#version-2');
  await expect(
    page.getByRole('region', { name: 'Original sources' }),
  ).toContainText('Final paragraph, construction targets');

  const health = 'attal-unicancer-financer-fonds-prevention-par-taxes';
  await page.goto('/en/records/' + health + '/');
  await expect(page.locator('.en-record-fields')).toContainText(
    'Funding would be guaranteed for five years.',
  );
  await expect(page.locator('.en-record-fields')).toContainText(
    'The fund would receive 10% of tobacco and alcohol tax revenue.',
  );
  await expect(
    page
      .getByRole('region', { name: 'Original sources' })
      .locator('a[href*=":~:text="]'),
  ).not.toHaveCount(0);
});
