import { test, expect } from '@playwright/test';

test('La Force Citoyenne reste consultable en français et en anglais, avec les conditions et les liens de la campagne', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    for (const en of [false, true]) {
      const candidate = en ? '/en/candidates/franck/' : '/candidats/franck/';
      const records = en ? '/en/records/' : '/mesures/';
      const response = await page.goto(candidate);
      expect(response?.status()).toBe(200);
      await expect(page.locator('h1')).toContainText('Franck');
      await expect(page.locator('main')).toContainText(
        en ? 'first name only' : 'seul prénom',
      );
      const portrait = page.locator('.profile-portrait .portrait-franck img');
      await expect(portrait).toBeVisible();
      await expect
        .poll(() =>
          portrait.evaluate((img: HTMLImageElement) => img.naturalWidth),
        )
        .toBeGreaterThan(0);
      const credits = en
        ? '/en/photo-credits/#franck'
        : '/credits-photos/#franck';
      await expect(
        page.locator('figure figcaption a[href="' + credits + '"]'),
      ).toBeVisible();
      await page.goto(credits);
      const entry = page.locator('#franck');
      await expect(entry).toContainText(
        en
          ? 'Portrait of Franck published by La Force Citoyenne'
          : 'Portrait de Franck publié par La Force Citoyenne',
      );
      await expect(entry).toContainText(
        en
          ? 'Permission to reproduce not documented'
          : 'Autorisation de reproduction non documentée',
      );
      await expect(
        entry.locator('a[href="https://france-2027.fr/presentation"]'),
      ).toHaveCount(1);
      for (const [id, wording] of [
        ['14', en ? '39-hour' : '39 heures'],
        ['240', en ? 'solidarity supplement at 65' : 'solidarité à 65 ans'],
      ]) {
        const result = await page.goto(records + 'franck-mesure-' + id + '/');
        expect(result?.status()).toBe(200);
        await expect(page.locator('main')).toContainText(wording);
        await expect(
          page
            .locator(
              'main a[href="https://france-2027.fr/mesure-id' + id + '"]',
            )
            .first(),
        ).toBeVisible();
        expect(
          await page.locator('html').evaluate((el) => el.scrollWidth),
        ).toBeLessThanOrEqual(320);
      }
    }
  } finally {
    await page.close();
  }
});
