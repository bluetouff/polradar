import { expect, test } from '@playwright/test';

test('le pied de page compact garde ses accès directs sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    await page.goto('/numerique/comparer/souverainete/');
    const footer = page.getByRole('contentinfo');
    const shortcuts = footer.getByRole('navigation', { name: 'Accès rapides' });
    await expect(
      shortcuts.getByRole('link', { name: 'Numérique' }),
    ).toHaveAttribute('href', '/numerique/');
    await expect(
      shortcuts.getByRole('link', { name: 'Toutes les rubriques' }),
    ).toHaveAttribute('href', '/rubriques/');
    await expect(
      footer.getByRole('link', { name: 'Confidentialité' }),
    ).toBeVisible();
    await shortcuts.getByRole('link', { name: 'Numérique' }).press('Enter');
    await expect(page).toHaveURL(/\/numerique\/$/);
  } finally {
    await page.close();
  }
});

test('la rubrique Sources et outils s’ouvre au clavier et affiche ses pictogrammes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  for (const [url, group, label, href] of [
    [
      '/numerique/comparer/souverainete/',
      'Sources et outils',
      'API et exports JSON',
      '/api/',
    ],
    ['/en/', 'Sources and tools', 'REST API guide', '/en/api/'],
  ] as const) {
    await page.goto(url);
    const footer = page.getByRole('contentinfo');
    const button = footer.getByRole('button', { name: group, exact: true });
    const target = footer.getByRole('link', { name: label, exact: true });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.press('Enter');
    await expect(button).toBeFocused();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(target).toHaveAttribute('href', href);
    await expect(target.locator('.icon')).toBeVisible();
    await button.press('Space');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  }
});
