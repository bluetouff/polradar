import { expect, test } from '@playwright/test';

const entryPoints = [
  ['/comparer/retraites/', '.retirement-target h3'],
  ['/en/compare/retirement-cohorts/', '.retirement-target h3'],
  ['/en/compare/retirement-age/', '.en-criterion-author'],
  ['/economie/simulateurs/electricite/', '#tariff-option'],
  ['/en/simulators/electricity-taxes/', '#tariff-option'],
  ['/economie/simulateurs/loyers/', 'form[data-household] input'],
  ['/en/simulators/rent-increase/', 'form[data-household] input'],
  ['/economie/scenarios/impot-revenu/', '#taxable-income'],
  ['/en/simulators/income-tax-indexation/', '#taxable-income'],
  ['/en/simulators/retirement-age/', '#english-cohort'],
] as const;

test('mobile shows the first pension proposal or calculator field before scrolling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [path, selector] of entryPoints) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.locator(selector).first()).toBeInViewport({
        ratio: 1,
      });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(360);
    });
  }
});

test('the calculator and its proposal coverage are reachable by keyboard', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/economie/simulateurs/');
  const directory = page.getByRole('link', { name: 'Outils de calcul' });
  await expect(directory).toBeInViewport();
  await directory.focus();
  await directory.press('Enter');
  await expect(page.locator('#outils-de-calcul')).toBeFocused();

  await page.goto('/en/simulators/payroll-csg/');
  const coverage = page.locator('.everyday-coverage summary');
  await expect(coverage).toBeInViewport();
  await coverage.focus();
  await coverage.press('Enter');
  await expect(coverage.locator('..')).toHaveJSProperty('open', true);
  await expect(
    coverage.locator('..').getByText('Candidates with documented positions'),
  ).toBeVisible();
  await coverage.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.locator('#salary-gross')).toBeFocused();
});
