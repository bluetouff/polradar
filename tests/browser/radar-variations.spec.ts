import { test, expect } from '@playwright/test';

const home = '/radar/evolutions/';
const comparison =
  '#vue=variations&candidat=philippe&depuis=2026-12-03&date=2026-12-04';
test('Les sorties du 4 décembre, leurs preuves et la chronologie au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(home + comparison);
  await expect(page.locator('#rv-controls')).toBeVisible();
  for (const width of [1440, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const portraits = page.locator('.rv-examples .portrait');
    await expect(portraits.first()).toBeVisible();
    expect(
      await portraits.evaluateAll((nodes) =>
        nodes.every((node) => {
          const { width: w, height: h } = node.getBoundingClientRect();
          const label = node.parentElement!.querySelector('span:last-child');
          return (
            w > 0 &&
            Math.abs(w - h) < 1 &&
            w <= 64 &&
            label !== null &&
            label.getBoundingClientRect().width > 40
          );
        }),
      ),
    ).toBe(true);
  }
  await expect(page.locator('#rv-kind')).toHaveText('Sorties de période');
  await expect(page.locator('.rv-day strong')).toHaveText([
    '1 sur 35',
    '0 sur 34',
  ]);
  await expect(page.locator('.rv-group b')).toHaveText(['1', '34', '0']);
  await expect(page.locator('.rv-dots .rv-yes')).toHaveCount(1);
  await expect(page.locator('.rv-dots .rv-no')).toHaveCount(34);
  await page.locator('#rv-proofs summary').first().press('Enter');
  await expect(page.locator('#rv-proofs li')).toContainText('Ifop');
  await expect(page.locator('#rv-proofs li a').first()).toHaveAttribute(
    'href',
    /^https:.*#page=8$/,
  );
  const cal = page.locator('#rv-steps summary');
  await expect(page.locator('#rv-plot circle')).toHaveCount(await cal.count());
  await cal.first().press('Enter');
  await expect(page.locator('#rv-steps details[open] li')).toHaveCount(3);
  await expect(cal.last()).toContainText('Aucun test');
  await expect(page.locator('#rv-memory')).toHaveAttribute(
    'href',
    /memoire\/#candidat=philippe&date=2026-12-04&depuis=2026-12-03&edition=[0-9a-f]{40}$/,
  );
  await page.locator('#rv-memory').press('Enter');
  await expect(page.locator('#rm-explain')).toHaveAttribute(
    'href',
    new RegExp(comparison + '&edition=[0-9a-f]{40}$'),
  );
});
test('Les deux relevés restent lisibles à 320 pixels et les dates inversées sont refusées', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(home + comparison);
  await expect(page.locator('#rv-select summary')).toBeVisible();
  await page.locator('#rv-select summary').press('Enter');
  await expect(page.locator('#rv-from')).toBeVisible();
  await page.locator('#rv-from').fill('2026-12-05');
  await expect(page.locator('#rv-result')).toBeHidden();
  await expect(page.locator('#rv-notice')).toContainText('deux dates valides');
  await page.locator('#rv-to').fill('2026-12-12');
  await page.locator('#rv-who').selectOption('melenchon');
  await expect(page.locator('.rv-day strong')).toHaveText([
    '39 sur 43',
    '51 sur 61',
  ]);
  await expect(page.locator('.rv-group b')).toHaveText(['9', '34', '27']);
  await expect(page.locator('.rv-dots .rv-unresolved')).toHaveCount(6);
  await expect(page.locator('#rv-detail')).toContainText('diminue');
  await expect(page.locator('#rv-link')).toHaveAttribute(
    'href',
    /depuis=2026-12-05&date=2026-12-12&edition=[a-f0-9]{40}$/,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto(home + comparison + '&edition=' + '0'.repeat(40));
  await expect(page.locator('#ev-invalid')).toBeVisible();
  await expect(page.locator('#rv-result')).toBeHidden();
});
test('Le bilan est masqué en cas de réponse incohérente', async ({ page }) => {
  await page.route('**/api/radar/memoire.json', (r) => r.fulfill({ json: {} }));
  await page.goto(home + comparison);
  await expect(page.locator('#rv-notice')).toContainText(
    'Impossible de vérifier',
  );
  await expect(page.locator('#rv-result')).toBeHidden();
});
test('Le Radar mène à une lecture sourcée sans script', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    await page.goto('/radar/');
    await page.locator('.rv-feature').click();
    await expect(page.locator('#rv-title')).toBeVisible();
    await expect(page.locator('#rv-proofs details').first()).toBeVisible();
    await expect(page.locator('#rv-controls')).toBeHidden();
    await expect(page.locator('#rd-static')).toBeVisible();
  } finally {
    await page.close();
  }
});
