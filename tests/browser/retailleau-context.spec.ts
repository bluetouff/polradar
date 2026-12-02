import { expect, test } from '@playwright/test';

test('les chiffres de la mesure 108 montrent leurs réserves à 320 pixels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/mesures/retailleau-retraites-1/');
  const numbers = page.locator('.measure-number-grid');
  const full = numbers
    .locator(':scope > div')
    .filter({ hasText: 'Âge du taux plein garanti' });
  await expect(full).toContainText('65 ans');
  await expect(full).toContainText('La proratisation');
  const ceiling = numbers
    .locator(':scope > div')
    .filter({ hasText: 'Plafond transitoire en 2028' });
  await expect(ceiling).toContainText('3 %');
  await expect(ceiling).toContainText('en hausse comme en baisse');
  const funding = numbers
    .locator(':scope > div')
    .filter({ hasText: 'Gain annoncé à l’horizon 2032' });
  await expect(funding).toContainText('9 Md€');
  await expect(funding).toContainText(
    'sans précision sur un montant annuel ou cumulé',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
