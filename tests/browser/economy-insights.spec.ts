import { test, expect } from '@playwright/test';

for (const en of [false, true]) {
  const language = en ? 'EN' : 'FR';
  const root = en ? '/en/economy/' : '/economie/';
  const finance = root + (en ? 'public-finances/' : 'finances-publiques/');
  const claims = root + (en ? 'claims/' : 'declarations/');
  const ids = en
    ? ['per-100-euros', 'two-figures-two-stories', 'figure-at-the-time']
    : ['sur-100-euros', 'deux-chiffres-deux-discours', 'chiffre-du-discours'];
  const titles = en
    ? [
        'For every €100',
        'Two figures, two stories',
        'The figure at the time of the speech',
      ]
    : [
        'Sur 100 €',
        'Deux chiffres, deux discours',
        'Le chiffre au moment du discours',
      ];
  test.describe(language + ' · Les trois repères sans JavaScript', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 820 },
    });
    test('les années, les deux périodes et les déclarations sont utilisables au clavier', async ({
      page,
    }) => {
      await page.goto(root);
      const cards = page.locator('.insights');
      await expect(cards.getByRole('heading')).toHaveText(titles);
      const [amount, trends, speech] = ids.map((id) => cards.locator('#' + id));
      await expect(amount.locator('dd:visible')).toHaveText(
        en ? ['€91.16', '€8.84'] : ['91,16 €', '8,84 €'],
      );
      await amount.getByRole('radio', { name: '2025' }).press('ArrowLeft');
      await expect(amount.getByRole('radio', { name: '2024' })).toBeFocused();
      await expect(amount.locator('dd:visible')).toHaveText(
        en ? ['€89.89', '€10.11'] : ['89,89 €', '10,11 €'],
      );
      await expect(trends.getByRole('img')).toHaveCount(2);
      await expect(trends.locator('.trend-values:visible small')).toHaveText([
        '2024',
        '2025',
        '2024',
        '2025',
      ]);
      await trends.getByRole('radio').first().press('ArrowRight');
      await expect(trends.locator('.trend-values:visible small')).toHaveText([
        '2020',
        '2025',
        '2020',
        '2025',
      ]);
      const timeline = speech.locator('.insight-view:visible');
      await expect(timeline.locator('li b')).toHaveText(
        en ? ['115.6%', '115.7%', '115.6%'] : ['115,6 %', '115,7 %', '115,6 %'],
      );
      await expect(
        timeline.getByRole('link', { name: 'Estelle Mercier' }),
      ).toHaveAttribute('href', claims + '#mercier-dette-2025');
      await speech.getByRole('radio').first().press('ArrowRight');
      await expect(timeline.locator('li b')).toHaveText(
        en ? ['5.1%', '5.1%', '5.1%'] : ['5,1 %', '5,1 %', '5,1 %'],
      );
      await expect(timeline.locator('.finding')).toHaveAttribute(
        'data-matches',
        'true',
      );
      for (const summary of await cards.locator('summary').all())
        await summary.press('Enter');
      await expect(
        cards.locator('.proof a[href^="https://"]:visible'),
      ).toHaveCount(3);
      await expect(trends.locator('.proof a[href*="#"]:visible')).toHaveCount(
        2,
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
      await timeline
        .getByRole('link', { name: 'Philippe Juvin' })
        .press('Enter');
      await expect(page).toHaveURL(claims + '#juvin-deficit-2025');
      for (const id of ['juvin-deficit-2025', 'mercier-dette-2025']) {
        const details = page.locator('#' + id + ' .claim-timeline');
        await details.locator('summary').press('Enter');
        await expect(details.locator('ol li')).toHaveCount(3);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
      await page.goto(finance);
      await expect(page.locator('.account-insights h2')).toHaveText(
        titles.slice(0, 2),
      );
      await page.locator('.account-insights .next a').first().press('Enter');
      await expect(page).toHaveURL(finance + '#accounts-title');
    });
  });
  test(
    language +
      ' · le lien de chaque carte restaure son choix et respecte le filtre du catalogue',
    async ({ page, context }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await context.grantPermissions(['clipboard-write', 'clipboard-read']);
      await page.goto(root + '?view=revised');
      for (const [index, id] of ids.entries()) {
        const card = page.locator('#' + id);
        const value = ['2022', '2020', 'juvin-deficit-2025'][index];
        await card.locator('input[value="' + value + '"]').check();
        const link = card.locator('.permalink');
        await link.click();
        await expect(card.getByRole('status')).toHaveText(
          en ? 'Link copied' : 'Lien copié',
        );
        const copied = await page.evaluate(() =>
          navigator.clipboard.readText(),
        );
        expect(copied).toBe(
          new URL(root + '?' + id + '=' + value + '#' + id, page.url()).href,
        );
        await expect(
          page.locator('.economy-filter input[value="revised"]'),
        ).toBeChecked();
        await page.goto(copied);
        await expect(
          card.locator('input[value="' + value + '"]'),
        ).toBeChecked();
        await expect(card.locator('.insight-view:visible')).toHaveCount(1);
        await page.goto(root + '?view=revised');
      }
      await page.goto(root + '?' + ids[0] + '=9999');
      await expect(
        page.locator('#' + ids[0] + ' input[value="2025"]'),
      ).toBeChecked();
      expect(errors).toEqual([]);
    },
  );
}
