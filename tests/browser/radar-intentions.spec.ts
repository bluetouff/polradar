import { test, expect } from '@playwright/test';

test('Radar mobile, ouvrir une analyse et corriger ses paramètres au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/radar/');
  await page.locator('nav.intentions a[href*="vue=face"]').press('Enter');
  const settings = page.locator('.ra-settings summary');
  await expect(settings).toContainText('30 jours');
  await expect(page.locator('#ra-jours')).toBeHidden();
  await settings.press('Enter');
  await page.locator('#ra-jours').selectOption('90');
  await expect(page.locator('#ra-jours')).toBeFocused();
  await settings.press('Enter');
  await expect(settings).toContainText('90 jours');
  await page.reload();
  await expect(settings).toContainText('90 jours');
  await page.goBack();
  await expect(page.locator('nav.intentions a')).toHaveCount(4);
  await page.locator('.rb-options summary').press('Enter');
  await expect(page.locator('.rb-index a[href*="vue=veille"]')).toBeVisible();
  await page.goto('/radar/analyses/#vue=lecture&enquete=inconnue');
  await expect(page.locator('#ra-error')).toContainText(
    'Sélection introuvable',
  );
  await expect(page.locator('#ra-body')).toBeEmpty();
});

test('Les liens sans JavaScript ne présentent pas un exemple comme la sélection', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    for (const path of [
      '/studio/#exemple',
      '/comparer/#comparaison?c=a,b',
      '/radar/analyses/#vue=alertes',
      '/radar/parcours/#vue=reports',
      '/radar/signaux/#vue=journal',
      '/radar/explorer/#vue=date',
    ]) {
      await page.goto(path);
      await expect(
        page
          .locator('main .notice')
          .filter({ hasText: /sélection du lien/i })
          .first(),
      ).toBeVisible();
    }
  } finally {
    await page.close();
  }
});
