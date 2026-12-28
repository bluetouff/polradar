import { expect, test } from '@playwright/test';

const debtPath = '/economie/scenarios/dette/';
const incomeTaxPath = '/economie/scenarios/impot-revenu/';

test('la trajectoire de dette se recalcule au clavier à 320 pixels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(debtPath);
  await expect(page.locator('[data-end-ratio]')).toHaveText('139,6');
  const primaryBalance = page.getByRole('combobox', {
    name: 'Solde primaire',
    exact: true,
  });
  await expect(primaryBalance).toHaveCSS(
    'background-image',
    /data:image\/svg\+xml.*202a32/i,
  );
  await primaryBalance.selectOption('0');
  await page.getByRole('button', { name: 'Recalculer' }).press('Enter');
  await expect(page.locator('[data-end-ratio]')).toHaveText('110,2');
  await page.getByText('Voir les ratios année par année').click();
  await expect(page.locator('[data-debt-cell="0-10"]')).toHaveText('110,2');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test('les trois barèmes recalculent l’impôt à revenu identique', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(incomeTaxPath);
  await expect(
    page.locator('[data-tax-result="voted"] [data-tax-amount]'),
  ).toContainText('104');
  const input = page.getByLabel('Revenu net imposable 2025 (€)');
  await input.fill('18000');
  await input.press('Enter');
  await expect(page.locator('[data-tax-amount]')).toHaveText([
    /126/,
    /142/,
    /105/,
  ]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test('les tableaux et les sources sont disponibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto(debtPath);
    await expect(page.locator('#debt-controls')).toBeHidden();
    await page.getByText('Voir les ratios année par année').click();
    await expect(page.locator('[data-debt-cell="0-0"]')).toHaveText('115,7');
    await page.getByText('Sources, formule et limites').click();
    await expect(
      page.getByRole('link', { name: /Debt Sustainability Monitor/ }),
    ).toBeVisible();

    await page.goto(incomeTaxPath);
    await expect(page.locator('#tax-scenario-form')).toBeHidden();
    await expect(page.locator('.tax-examples tbody tr')).toHaveCount(4);
    await page.getByText('Sources et méthode du calcul').click();
    await expect(
      page.getByRole('link', { name: 'BOFiP du 7 avril 2026' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
