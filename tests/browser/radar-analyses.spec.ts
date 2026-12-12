import { test, expect } from '@playwright/test';

const home = '/radar/analyses/';
const api = '/api/radar/analyses.json';
const storage = 'polradar.radar.alertes.v1';
const survey = 'ifop-2026-12-07';
test('Neuf analyses au clavier, sur téléphone et sur ordinateur', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const [width, base] of [
    [320, home],
    [390, '/en/radar/analysis/'],
    [1366, home],
  ] as const) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(base);
    await expect(page.locator('#ra-body')).toBeVisible();
    for (const view of [
      'ecarts',
      'robustesse',
      'origine',
      'instituts',
      'questions',
      'lecture',
      'solidite',
      'alertes',
      'face',
    ]) {
      const nav = page.locator('[data-ra="' + view + '"]');
      if (width < 600) await page.locator('#ra-menu summary').press('Enter');
      await nav.press('Enter');
      await expect(nav).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('#ra-controls h2')).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await expect(page.locator('#ra-error')).toBeHidden();
    }
  }
  expect(errors).toEqual([]);
});
test('Listes, exclusions puis deux instituts sur une liste commune', async ({
  page,
}) => {
  await page.goto(home + '#vue=face&jours=0');
  await expect(page.locator('.ra-survey').first()).toBeVisible();
  const axis = await page.locator('.ra-survey .ra-axis').first().boundingBox();
  const zero = await page.locator('.ra-pair-key b').boundingBox();
  expect(
    Math.abs(axis!.x + axis!.width / 2 - zero!.x - zero!.width / 2),
  ).toBeLessThan(2);
  await page.locator('.ra-survey').first().press('Enter');
  await expect(
    page.locator('.ra-list details[open] .ra-item').first(),
  ).toContainText('Mélenchon');
  await page.locator('[data-ra=robustesse]').click();
  await expect(page.locator('#ra-jours')).toHaveValue('0');
  await page.selectOption('#ra-institut', 'Ifop');
  await expect(page.locator('#ra-institut')).toBeFocused();
  await expect(page.locator('.ra-halves table')).toHaveCount(2);
  await expect(
    page.locator('.ra-survey').filter({ hasText: 'Ifop' }),
  ).toHaveCount(0);
  await page.selectOption('#ra-only', 'repeated');
  await page.reload();
  await expect(page.locator('#ra-only')).toHaveValue('repeated');
  await page.goto(home + '#vue=instituts&jours=0');
  await expect(page.locator('#ra-body table')).toContainText('B − A');
  const labels = await page.locator('.ra-halves h3').allTextContents();
  expect(labels).toHaveLength(2);
  expect(labels[0].slice(4)).not.toBe(labels[1].slice(4));
  await page.locator('#ra-body a[href*="vue=robustesse"]').click();
  await expect(page.locator('#ra-only')).not.toHaveValue('');
});
test('Extrait local, page précise, six questions et export de la preuve', async ({
  page,
}) => {
  await page.goto(home + '#vue=origine');
  await page.locator('#ra-extrait').fill('<script>70</script>');
  await page.locator('#ra-extrait').press('Enter');
  await expect(page.locator('#ra-body [role=alert]')).toContainText(
    'scores exacts',
  );
  await page
    .locator('#ra-extrait')
    .fill('Dans mon brouillon Lisnard est à 23 %, Mélenchon à 21 %');
  await page.locator('#ra-extrait').press('Enter');
  await expect(page.locator('#ra-body .ra-list')).toContainText('Lisnard 23 %');
  expect(page.url()).not.toContain('brouillon');
  expect(page.url()).toContain('lisnard%3D23');
  const hit = page
    .locator('#ra-body .ra-item')
    .filter({
      has: page.locator('a[href*="ifop-2026-12-10-10423-p5-lisnard"]'),
    })
    .first();
  await expect(hit.locator('a[href*="#page="]').first()).toBeVisible();
  await hit.locator('a[href*="vue=lecture"]').first().click();
  await expect(page.locator('#ra-enquete')).toHaveValue(survey);
  await expect(page.locator('.ra-reading h3')).toHaveCount(6);
  await expect(page.locator('.ra-reading')).toContainText('36 %');
  const promise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en JSON' }).click();
  const download = await promise;
  expect(download.suggestedFilename()).toBe('polradar-' + survey + '.json');
  const stream = await download.createReadStream();
  let raw = '';
  for await (const b of stream) raw += b;
  const exported = JSON.parse(raw);
  expect(exported.reading.runoffs).toBe(4);
  expect(exported.evidence[0].source).toMatch(/^https:/);
});
test('Bases des tableaux, certitude, vote déclaré et choix hors intention', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(home + '#vue=solidite');
  const body = page.locator('#ra-body');
  await expect(body.locator('table').first()).toContainText('70 %');
  await page.selectOption('#ra-type', 'turnout');
  await expect(body).toContainText('67 %');
  await page.selectOption('#ra-type', 'abstention');
  await expect(body).toContainText('Blanc ou nul');
  await expect(body.locator('table').first()).toContainText('4 %');
  await page.selectOption('#ra-type', 'loyalty');
  await expect(body.locator('table').first()).toContainText('74 %');
  await expect(body.locator('table').first().locator('thead')).toContainText(
    'JLM',
  );
  await expect(body).not.toContainText('[object');
  await expect(body.locator('table').first()).toContainText('n.d.');
  await page.selectOption('#ra-type', 'none');
  await expect(body.locator('.ra-result').first()).toBeVisible();
  await page.selectOption('#ra-type', 'preference');
  await expect(body).toContainText('meilleur président');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
test('Règles locales, relecture après changement et suppression', async ({
  page,
}) => {
  await page.goto(home + '#vue=alertes');
  await page.selectOption('#ra-regle', 'gap');
  await page.selectOption('#ra-threshold', '0.5');
  await page.getByRole('button', { name: 'Suivre cette règle' }).click();
  await expect(
    page.getByRole('button', { name: 'Supprimer l’alerte' }),
  ).toBeVisible();
  await page.evaluate((key) => {
    const rules = JSON.parse(localStorage.getItem(key)!);
    rules[0].seen = 'ancien';
    localStorage.setItem(key, JSON.stringify(rules));
  }, storage);
  await page.reload();
  await expect(page.locator('#ra-update')).toContainText('Alerte modifiée');
  await page.getByRole('button', { name: 'Marquer comme lu' }).click();
  await expect(page.locator('#ra-update')).toBeHidden();
  await page.getByRole('button', { name: 'Supprimer l’alerte' }).click();
  expect(await page.evaluate((key) => localStorage.getItem(key), storage)).toBe(
    '[]',
  );
  await page.selectOption('#ra-regle', 'duel');
  await expect(page.locator('#ra-jours')).toHaveCount(0);
  await page.selectOption('#ra-regle', 'claim');
  await expect(page.locator('#ra-frequency')).toBeVisible();
});
test('Édition incompatible et lecture sans JavaScript', async ({
  page,
  browser,
}) => {
  await page.route(api, (route) => route.fulfill({ json: { version: 1 } }));
  await page.goto(home);
  await expect(page.locator('#ra-error')).toBeVisible();
  await expect(page.locator('#ra-static')).toBeVisible();
  const noJS = await browser.newPage({
    javaScriptEnabled: false,
    baseURL: new URL(page.url()).origin,
  });
  try {
    await noJS.goto(home);
    await expect(noJS.locator('#ra-static')).toContainText('Face-à-face');
    await expect(noJS.locator('#ra-controls')).toBeHidden();
  } finally {
    await noJS.close();
  }
});
