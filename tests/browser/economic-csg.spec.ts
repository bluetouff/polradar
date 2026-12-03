import { expect, test } from '@playwright/test';

test('la CSG compare deux allègements et montre la part imposable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/economie/scenarios/csg/');
  await expect(
    page.getByRole('heading', { name: 'La CSG sur le salaire' }),
  ).toBeVisible();
  const attal = page.locator('[data-csg="attal"]');
  const appel = page.locator('[data-csg="appel"]');
  const salary = page.getByLabel('Salaire brut mensuel');
  await expect(attal.locator('[data-csg-gain]')).toHaveText(/180,78/);
  await expect(attal.locator('[data-csg-taxable]')).toHaveText(/133,62/);
  await expect(appel.locator('[data-csg-gain]')).toHaveText(/90,39/);
  await salary.focus();
  await expect(salary).toBeFocused();
  await salary.selectOption('500000');
  await expect(salary).toHaveValue('500000');
  await expect(attal.locator('[data-csg-gain]')).toHaveText(/451,95/);
  await expect(appel.locator('[data-csg-gain]')).toHaveText(/146,89/);
  await expect(appel.locator('[data-csg-taxable]')).toHaveText(/108,57/);
  await salary.selectOption('400000');
  await expect(salary).toHaveValue('400000');
  await expect(appel.locator('[data-csg-gain]')).toHaveText(/146,89/);
  await expect(appel.locator('[data-csg-bar]')).toHaveAttribute(
    'width',
    '14689',
  );
  await expect(
    appel.getByRole('link', { name: 'Source originale' }),
  ).toHaveAttribute('href', /davidsaforcada\.fr\/.+#page=4$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('le scénario CSG fournit un exemple et sa méthode sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/economie/scenarios/csg/');
    await expect(page.getByLabel('Salaire brut mensuel')).toBeHidden();
    await expect(page.locator('[data-csg-gain]').first()).toHaveText(/180,78/);
    await page
      .getByText('Sources et méthode du calcul', { exact: true })
      .click();
    await expect(
      page.getByRole('link', { name: /barème 2026 de Service Public/ }),
    ).toHaveAttribute(
      'href',
      'https://www.service-public.gouv.fr/particuliers/vosdroits/F2302',
    );
  } finally {
    await context.close();
  }
});
