import { expect, test } from '@playwright/test';
import budgets from '../../src/data/programme-budgets.json' with { type: 'json' };

test('English programme budgets retain the full ledger and source chart proportions without JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/budget-programmes/');
    const amounts = page.locator('.budget-entry');
    const entryIds = budgets.profiles.flatMap(({ entries }) =>
      entries.map(({ id }) => id),
    );
    await expect(amounts).toHaveCount(entryIds.length);
    const bars = await amounts.evaluateAll((elements) =>
      elements.map((entry) => ({
        id: entry.id,
        widths: [...entry.querySelectorAll('svg[role="img"] rect')].map((bar) =>
          bar.getAttribute('width'),
        ),
      })),
    );
    expect(bars.map(({ id }) => id).sort()).toEqual(entryIds.sort());
    const fund = page.locator('#polony-fonds-investissements');
    const fundSources = fund.locator('a[href^="https://"]');
    await expect(fund.locator('.budget-number')).toContainText('27 Md€');
    await expect(fund).toContainText('Quinze ans dans le livret');
    await expect(fund).toContainText('40 milliards d’euros par an sur dix ans');
    await expect(fund).toContainText(
      'Le scénario du meeting ne s’y ajoute pas',
    );
    const documents = await fundSources.evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')).sort(),
    );
    expect(documents).toEqual([
      'https://www.npolony.fr/discours/premier-meeting/un-new-deal-productif',
      'https://www.npolony.fr/projet/mesures/programme-mesures.pdf',
      'https://www.youtube.com/watch?v=Th1qBzG5r9s&t=3921s',
    ]);
    await page
      .locator('a[hreflang="en"][href="/en/programme-budgets/"]')
      .first()
      .press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Programme budgets',
    );
    expect(
      await amounts.evaluateAll((elements) =>
        elements.map((entry) => ({
          id: entry.id,
          widths: [...entry.querySelectorAll('svg[role="img"] rect')].map(
            (bar) => bar.getAttribute('width'),
          ),
        })),
      ),
    ).toEqual(bars);
    await expect(fund.locator('.budget-number')).toContainText('€27bn');
    await expect(fund).toContainText(
      'The booklet sets out a 15-year investment plan',
    );
    await expect(fund).toContainText('€40 billion a year for ten years');
    await expect(fund).toContainText('The rally scenario is an alternative');
    expect(
      await fundSources.evaluateAll((links) =>
        links.map((link) => link.getAttribute('href')).sort(),
      ),
    ).toEqual(documents);
    const construction = page.locator('#melenchon-investissement-btp');
    await expect(construction.getByRole('heading', { level: 3 })).toHaveText(
      'Construction and housing plan, state share',
    );
    await expect(construction).toContainText('€12.01bn');
    await expect(construction).toContainText('€12bn');
    const range = page.locator('#ruffin-logements-jeunes');
    await expect(range.locator('.budget-number')).toContainText(
      '€8bn to €12bn',
    );
    await expect(range).toContainText(
      'Total additional investment over five years',
    );
    expect(
      await page.locator('html').evaluate((node) => node.scrollWidth),
    ).toBe(320);
  } finally {
    await context.close();
  }
});

test('budget filters and source documents work after opening the English link from campaign finance', async ({
  page,
}) => {
  await page.goto('/en/campaign-finance/');
  await page
    .getByRole('main')
    .getByRole('link', { name: 'Programme budgets', exact: true })
    .click();
  await page.locator('#budget-candidate').selectOption('philippe');
  await page.locator('#budget-period').selectOption('annuel');
  await expect(page.locator('#budget-empty')).toBeVisible();
  await page.locator('#budget-period').selectOption('horizon');
  await expect(page.locator('.budget-entry:visible')).toHaveCount(1);
  await expect(page.locator('#budget-status')).toHaveText(
    '1 candidate · 1 documented amount',
  );
  const budget = page.locator('#philippe-trajectoire');
  await expect(budget.locator('.budget-number')).toContainText('€150bn');
  await expect(budget.getByRole('img')).toHaveAttribute(
    'aria-label',
    /Announced breakdown.*Social expenditure/,
  );
  await budget
    .getByText('Source document and location', { exact: true })
    .click();
  await expect(budget.getByRole('link').last()).toHaveAttribute(
    'href',
    /^https:\/\//,
  );
  await page.getByRole('button', { name: 'Reset' }).click();
  await expect(page.locator('#budget-candidate')).toHaveValue('');
});
