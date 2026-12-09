import { expect, test } from '@playwright/test';
import history from '../../src/data/daily-updates.json' with { type: 'json' };

test.use({ javaScriptEnabled: false });

test('les derniers passages restent liés et les anciens justificatifs sont lisibles au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 365, height: 780 });
  const oldest = history.at(-1)!;
  const anchor = '#passage-' + oldest.run + '-' + oldest.attempt;
  await page.goto('/mises-a-jour/#journal-veille');
  await expect(page.locator('#journal-veille')).toBeVisible();
  await expect(page.locator(anchor)).toHaveCount(0);
  const link = page.getByRole('link', {
    name: 'Consulter toutes les collectes conservées',
  });
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/mises-a-jour\/archives\/$/);
  await expect(page.locator('.daily-run')).toHaveCount(history.length);
  await page.goto('/mises-a-jour/archives/' + anchor);
  const passage = page.locator(anchor);
  await expect(passage.locator('time')).toHaveAttribute('datetime', oldest.at);
  await passage.locator('summary').first().focus();
  await page.keyboard.press('Enter');
  const source = passage.getByRole('link', { name: 'Exécution GitHub ↗' });
  await expect(source).toBeVisible();
  await expect(source).toHaveAttribute(
    'href',
    new RegExp(
      '/actions/runs/' + oldest.run + '/attempts/' + oldest.attempt + '$',
    ),
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(365);
});
