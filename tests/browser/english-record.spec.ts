import { expect, test } from '@playwright/test';

const record = 'groupe-rn-successions-immobilier-300000';
const version = record + '-v2';

for (const width of [320, 1440]) {
  test.describe('Detailed English record at ' + width + ' px', () => {
    test.use({ viewport: { width, height: 900 }, javaScriptEnabled: false });

    test('opens the exact version, preserves attribution and links to the original source', async ({
      page,
    }) => {
      await page.goto('/en/candidates/lepen/policies/budget/#' + version);
      const card = page.locator('#' + version);
      const title = await card.getByRole('heading', { level: 3 }).innerText();
      const link = card.getByRole('link', {
        name: 'Read the full record in English',
      });
      await link.focus();
      await expect(link).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(new RegExp('/en/records/' + record + '/$'));
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
      await expect(page.locator('[data-policy-version]')).toHaveAttribute(
        'data-policy-version',
        version,
      );
      await expect(page.locator('[data-offline-author]')).toHaveText(
        'Rassemblement national parliamentary group',
      );
      await expect(
        page.getByText('300,000 euros', { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText('1.2 billion euros', { exact: true }),
      ).toBeVisible();
      await expect(
        page
          .getByRole('region', { name: 'Original sources' })
          .getByRole('link'),
      ).toHaveAttribute('href', /^https:\/\/.+#page=12$/);
      await expect(
        page.getByRole('link', { name: 'Version 1 (French)' }),
      ).toHaveAttribute('href', '/mesures/' + record + '/#version-1');
      await expect(
        page.locator('link[rel="alternate"][hreflang="fr"]'),
      ).toHaveAttribute('href', 'https://polradar.fr/mesures/' + record + '/');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page
        .getByRole('link', { name: 'Read this version in French' })
        .click();
      await expect(page).toHaveURL(
        new RegExp('/mesures/' + record + '/#version-2$'),
      );
      await expect(page.locator('main .breadcrumbs')).toContainText(
        'Groupe Rassemblement national',
      );
      await expect(
        page.locator('link[rel="alternate"][hreflang="en"]'),
      ).toHaveAttribute(
        'href',
        'https://polradar.fr/en/records/' + record + '/',
      );
    });
  });
}
