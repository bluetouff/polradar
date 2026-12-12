import { expect, test } from '@playwright/test';
import { englishSimulators } from '../../src/lib/english-simulators.mjs';

const directory = '/en/simulators/';
const sampleAmounts: Record<string, string> = {
  'minimum-wage': '€1,501.94',
  'working-hours': '35 h',
  'income-tax': '€2,103.99',
  'rent-increase': '€606.91',
  'first-home': '€11,613.30',
  'fuel-prices': '€78.06',
  'commuter-pass': '€37.50',
  'childcare-cost': '€297.60',
  'family-benefits': 'Not eligible',
  'doctor-visit': '€21',
  'inheritance-tax': '€8,194.35',
};

test('the English directory and export link every calculator to its paired example', async ({
  browser,
  baseURL,
  request,
}) => {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 320, height: 900 },
    javaScriptEnabled: false,
  });
  try {
    await page.goto(directory);
    const links = await page
      .locator('.daily-tool[href^="/en/simulators/"]')
      .evaluateAll((rows) => rows.map((row) => row.getAttribute('href')));
    const published = await (
      await request.get('/api/presentations-en.json')
    ).json();
    expect(published.simulators).toEqual(englishSimulators);
    expect(links).toEqual(englishSimulators.map(({ url }) => url));
    await expect(
      page.locator(
        '#everyday-policy a[href="/en/questions/fiscalite-transmission-patrimoine/"]',
      ),
    ).toBeVisible();
    for (const { url, title, originalUrl } of englishSimulators) {
      expect((await page.goto(url))?.ok()).toBe(true);
      await expect(
        page.getByRole('heading', { level: 1, name: title }),
      ).toBeVisible();
      const slug = url.split('/')[3];
      if (slug === 'inheritance-tax') {
        await expect(page.locator('[data-proposal-count]')).toHaveText(
          /^\s*\d+\s+proposals\s*$/,
        );
        await expect(
          page.getByText(
            'The exemption would not apply if one person works under the other’s authority.',
            { exact: false },
          ),
        ).toHaveAttribute('lang', 'en');
      }
      if (sampleAmounts[slug]) {
        await expect(
          page.locator('[data-simulator-amount]').first(),
        ).toHaveText(sampleAmounts[slug]);
        await expect(page.locator('[data-household]')).toBeHidden();
      }
      if (!originalUrl.includes('#')) {
        await expect(
          page.locator('link[rel="alternate"][hreflang="fr"]'),
        ).toHaveAttribute('href', 'https://polradar.fr' + originalUrl);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
  } finally {
    await page.close();
  }
});

test('natural English queries lead to the relevant calculator and maintain the original proof link', async ({
  page,
}) => {
  const tool = englishSimulators.find(({ url }) =>
    url.endsWith('/rent-increase/'),
  )!;
  await page.route('**/api/v1/reponse', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.question).toBe('rent increase');
    expect(body.language).toBe('en');
    await route.fulfill({
      json: {
        revisionDuSite: 'b'.repeat(40),
        donnees: {
          etat: 'documente',
          couverture: { total: 1 },
          presentation: { language: 'en', title: 'Search results' },
          resultats:
            body.mode === 'recherche'
              ? [
                  {
                    id: tool.id,
                    statut: 'simulateur',
                    titre: 'Loyer mensuel',
                    url: 'https://polradar.fr' + tool.originalUrl,
                    passageIndexe: { texte: 'Révision selon l’IRL' },
                  },
                ]
              : [],
        },
      },
    });
  });
  await page.goto('/en/search/');
  const search = page.getByRole('textbox', {
    name: 'Question or search terms',
  });
  await search.fill('rent increase');
  await search.press('Enter');
  await expect(page.getByRole('link', { name: tool.title })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Search type' })
    .selectOption('recherche');
  await search.press('Enter');
  const card = page.getByRole('article').filter({ hasText: tool.title });
  await expect(
    card.getByRole('link', { name: 'Open record (French)' }),
  ).toHaveAttribute('href', tool.originalUrl);
  const link = card.getByRole('link', { name: 'Open the English calculator' });
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(tool.url + '$'));
  const amount = page.getByLabel('Current rent excluding service charges (€)');
  await amount.fill('750');
  await amount.press('Enter');
  await expect(page.locator('[data-simulator-amount]').first()).toHaveText(
    '€758.64',
  );
});

test('English household inputs and specialist calculators update their results', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') requests.push(request.method());
  });
  await page.goto(directory + 'payroll-csg/');
  const gross = page.getByLabel('Gross monthly pay (€)');
  await gross.fill('2,00');
  await gross.press('Enter');
  await expect(gross).toHaveAttribute('aria-invalid', 'true');
  await expect(gross).toBeFocused();
  await gross.fill('3,000');
  await gross.press('Enter');
  await expect(page.locator('#salary-total')).toHaveText('€271.17');
  await page.goto(directory + 'electricity-taxes/');
  const tariff = page.getByLabel('Tariff option');
  await tariff.selectOption('off-peak');
  await page.getByLabel('Annual usage in kWh').fill('4,000');
  const offPeak = page.getByLabel('Off-peak kWh included in the annual total');
  await offPeak.fill('4,001');
  await offPeak.press('Enter');
  await expect(offPeak).toHaveAttribute('aria-invalid', 'true');
  await expect(offPeak).toBeFocused();
  await offPeak.fill('1,000');
  await offPeak.press('Enter');
  await expect(page.locator('#energy-base')).toHaveText('€801.50');
  await page.getByLabel('Include the standing charge').check();
  await offPeak.press('Enter');
  await expect(page.locator('#energy-base')).toHaveText('€992.31');
  await page.goto(directory + 'retirement-age/');
  await page
    .getByRole('combobox', { name: 'Date of birth' })
    .selectOption('1962');
  await page.getByRole('button', { name: 'Show retirement rules' }).click();
  await expect(page.locator('[data-birth-cohort="1962"]')).toBeVisible();
  await expect(
    page.locator('[data-birth-cohort="1969-et-apres"]'),
  ).toBeHidden();
  await page.goto(directory + 'public-finances/');
  await page.getByLabel('Revenue change (A)').fill('0.5');
  await page.getByLabel('Compare a second scenario').check();
  await page.getByLabel('Spending change (B)').fill('0.5');
  await page
    .getByRole('button', { name: 'Calculate the fiscal balance' })
    .click();
  await expect(page.locator('[data-budget-value="a-balance"]')).toHaveText(
    '-4.6',
  );
  await expect(page.locator('[data-budget-value="b-balance"]')).toHaveText(
    '-5.6',
  );
  await expect(
    page.getByRole('button', { name: 'Download the scenario (JSON)' }),
  ).toBeVisible();
  expect(requests).toEqual([]);
});

test('English economic scenarios keep the calculations, controls and versioned sources', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(directory + 'public-debt/');
  await expect(page.locator('[data-end-ratio]')).toHaveText('139.6');
  await page
    .getByRole('combobox', { name: 'Primary balance', exact: true })
    .selectOption('0');
  await page
    .getByRole('button', { name: 'Update the debt scenarios' })
    .press('Enter');
  await page.getByText('See the ratios year by year').click();
  await expect(page.locator('[data-debt-cell="0-10"]')).toHaveText('110.2');
  await page.getByText('Sources, formula and limits').click();
  await expect(
    page.getByRole('link', { name: 'Debt Sustainability Monitor 2025' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Income tax indexation' }).click();
  const income = page.getByLabel('2025 net taxable income (€)');
  await income.fill('18000');
  await income.press('Enter');
  await expect(page.locator('[data-tax-amount]')).toHaveText([
    '€126',
    '€142',
    '€105',
  ]);
  await page.getByRole('link', { name: 'CSG cuts' }).click();
  await page
    .getByLabel('Gross monthly salary', { exact: true })
    .selectOption('custom');
  const gross = page.getByLabel('Your gross monthly salary (€)');
  await gross.fill('2,00');
  await expect(gross).toHaveAttribute('aria-invalid', 'true');
  await gross.fill('3,000');
  await expect(page.locator('[data-csg-gain]')).toHaveText([
    '+€271.17',
    '+€124.28',
  ]);
  await expect(
    page.getByRole('link', { name: 'Record (French), version 2' }).first(),
  ).toHaveAttribute('href', '/mesures/attal-csg-salaires/#version-2');
});
