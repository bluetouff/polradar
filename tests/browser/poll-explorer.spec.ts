import { test, expect } from '@playwright/test';

test('le classement et les duels ouvrent le bon scénario et la page de ses résultats', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bars = page.locator('#poll-bars');
  const source = page.locator('#poll-quick-source');
  const duels = page.locator('.poll-duels a');
  const alternatives = page.locator('#poll-related');
  await page.goto('/sondages/#enquete=elabe-2026-12-10-p8');
  await expect(page.locator('#poll-scenario')).toBeEnabled();
  await expect(bars.locator('.poll-bar-row')).toHaveCount(15);
  await expect(bars.locator('.poll-bar-row').nth(2)).toBeInViewport();
  await expect(source).toHaveAttribute('href', /#page=8$/);
  await expect(page.locator('#poll-sample')).toContainText('non précisé');
  const scale = bars.locator('.poll-scale span').last();
  const max = parseFloat(await scale.innerText());
  const lisnard = bars
    .locator('.poll-bar-row')
    .filter({ hasText: 'David Lisnard' });
  await expect(lisnard).toContainText('14,5 %');
  expect(
    (Number(await lisnard.locator('.poll-bar-fill').getAttribute('width')) *
      max) /
      100,
  ).toBeCloseTo(14.5);
  await page.locator('#poll-jump').press('Enter');
  await expect(alternatives).toBeFocused();
  await expect(page).toHaveURL(/#enquete=elabe-2026-12-10-p8$/);
  await expect(duels).toHaveCount(4);
  await expect(alternatives.locator('.poll-lists a')).toHaveCount(4);
  const duel = duels.filter({ hasText: 'David Lisnard' });
  await expect(duel.locator('strong')).toHaveText(['50,5 %', '49,5 %']);
  await duel.press('Enter');
  await expect(page.locator('#poll-results-heading')).toBeFocused();
  await expect(page).toHaveURL(/#enquete=elabe-2026-12-10-p26$/);
  await expect(source).toHaveAttribute('href', /#page=26$/);
  await expect(bars.locator('.poll-bar-row > span')).toHaveText([
    'David Lisnard',
    'Marine Le Pen',
  ]);
  await expect(bars.locator('strong')).toHaveText(['50,5 %', '49,5 %']);
  await expect(bars.locator('.poll-split rect')).toHaveAttribute(
    'width',
    '50.5',
  );
  await expect(page.locator('#poll-no-intention')).toContainText('31 %');
  await expect(duels).toHaveCount(3);
  await expect(duel).toHaveCount(0);
  await alternatives
    .locator('a[href="#enquete=elabe-2026-12-10-p15"]')
    .press('Enter');
  await expect(source).toHaveAttribute('href', /#page=15$/);
  await expect(lisnard).toContainText('21 %');
  await expect(bars.locator('.poll-split')).toHaveCount(0);
  expect(parseFloat(await scale.innerText())).toBe(max);
  expect(
    (Number(await lisnard.locator('.poll-bar-fill').getAttribute('width')) *
      max) /
      100,
  ).toBeCloseTo(21);
});

test('un seuil reste un seuil et la source directe distingue rapport et notice', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/sondages/#enquete=opinionway-2026-11-12-10371-p13');
  const row = page
    .locator('.poll-bar-row')
    .filter({ hasText: 'Karim Bouamrane' });
  await expect(row).toContainText('Moins de 1 %');
  await expect(row.locator('svg')).toHaveCount(0);
  await expect(page.locator('#poll-sample')).toContainText('611');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto('/sondages/#enquete=odoxa-2026-10-14-philippe');
  await expect(page.locator('#poll-quick-source')).toHaveAttribute(
    'href',
    /\.pdf#page=12$/,
  );
  await expect(page.locator('#poll-method [data-poll-notice]')).toHaveAttribute(
    'href',
    /#page=1$/,
  );
});
