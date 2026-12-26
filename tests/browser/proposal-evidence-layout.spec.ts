import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 360, height: 740 }, javaScriptEnabled: false });

const record = 'groupe-rn-successions-immobilier-300000';

for (const language of ['fr', 'en']) {
  test(`the exact source and its passage are on the first mobile screen (${language})`, async ({
    page,
  }) => {
    const english = language === 'en';
    const id = english ? 'record-sources' : 'sources';
    await page.goto((english ? '/en/records/' : '/mesures/') + record + '/');
    const section = page.getByRole('region', {
      name: english ? 'Original sources' : 'Références',
      exact: true,
    });
    const link = section.getByRole('link').first();
    const passage = section
      .locator(english ? '.en-source-locator:visible' : '.proposal-locator')
      .first();
    await expect(link).toHaveAttribute('href', /^https:\/\/.+#page=12$/);
    await expect(passage).toContainText(english ? 'p. 12' : 'page 12');
    const bar = await page
      .locator('.publication-header .site-navigation')
      .boundingBox();
    const box = await passage.boundingBox();
    expect(bar).not.toBeNull();
    expect(box).not.toBeNull();
    expect(box!.y + box!.height).toBeLessThanOrEqual(bar!.y);

    await page
      .getByRole('link', {
        name: english ? 'Sources' : 'Références',
        exact: true,
      })
      .press('Enter');
    await expect(page).toHaveURL(new RegExp('#' + id + '$'));
    await expect(page.locator('#' + id)).toBeFocused();
  });
}
