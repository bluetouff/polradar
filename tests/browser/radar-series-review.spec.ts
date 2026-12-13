import { expect, test } from '@playwright/test';

const home = '/radar/evolutions/';
const api = '/api/radar/series.json';

test('Premier tour au clavier, de la série à la famille puis aux questionnaires sourcés', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requests: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname === api) requests.push(req.url());
  });
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto(home);
  await expect(page.locator('#rv-controls summary')).toBeVisible();
  await page.locator('#rv-controls summary').press('Enter');
  await expect(page.locator('#rv-who')).toBeVisible();
  expect(requests).toHaveLength(0);
  await page.locator('.ev-tabs [data-view="series"]').press('Enter');
  const panel = page.locator('.rsr');
  const current = panel.locator('.rsr-chart [aria-current]');
  await expect(current).toBeVisible();
  const next = panel.locator('.rsr-chart a:not([aria-current])').first();
  const ref = await next.getAttribute('href');
  await next.press('Enter');
  await expect(current).toHaveAttribute('href', ref!);
  await expect(current).toBeFocused();
  await panel
    .getByRole('link', { name: 'Familles de scénarios' })
    .press('Enter');
  const family = panel.getByRole('combobox', {
    name: 'Hypothèse',
    exact: true,
  });
  await family.selectOption('gauche-hors-lfi');
  await expect(panel.locator('.rsr-margin h3')).toHaveText(
    'Gauche unie hors LFI',
  );
  await family.selectOption('droite-centre');
  await expect(panel.locator('.rsr-margin h3')).toContainText(
    'droite et du centre',
  );
  await expect(panel.locator('.rsr-family')).toContainText('Édouard Philippe');
  await expect(panel.locator('.rsr-family')).toContainText('David Lisnard');
  const compare = panel.getByRole('link', {
    name: 'Comparer ces deux questionnaires',
  });
  const selected = await compare.getAttribute('href');
  await compare.press('Enter');
  await expect(panel.locator('.rsr-test')).toHaveCount(2);
  await expect(panel.locator('.rsr-field')).toHaveCount(5);
  await expect(panel.locator('.rsr-field[open] summary')).toContainText(
    'Question posée',
  );
  for (const item of await panel.locator('.rsr-test').all()) {
    await expect(
      item.getByRole('link', { name: /Questionnaire p\./ }),
    ).toHaveAttribute('href', /^https:\/\/.+#page=\d+$/u);
  }
  await expect(panel.locator('.rsr-foot a')).toHaveAttribute(
    'href',
    new RegExp(selected! + '&edition=[a-f0-9]{40}$'),
  );
  await expect(panel.locator('.rsr-chart')).toHaveCount(0);
  expect(requests).toHaveLength(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto(home + '#vue=series&ref=inconnue');
  await expect(panel).toContainText('Cette sélection ne figure pas');
  await expect(panel.locator('.rsr-test')).toHaveCount(0);
  expect(errors).toEqual([]);
});
