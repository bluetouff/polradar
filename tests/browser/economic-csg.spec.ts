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
  const salary = page.getByLabel('Salaire brut mensuel', { exact: true });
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

test('la saisie libre conserve les centimes sans réseau ni stockage', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/economie/scenarios/csg/', { waitUntil: 'networkidle' });
  const browserState = () =>
    page.evaluate(() => ({
      local: { ...localStorage },
      session: { ...sessionStorage },
      cookie: document.cookie,
    }));
  const initialState = await browserState();
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const select = page.getByRole('combobox', { name: 'Salaire brut mensuel' });
  await select.selectOption('custom');
  await select.press('Tab');
  const salary = page.getByRole('textbox', {
    name: 'Votre salaire brut mensuel',
  });
  await expect(salary).toBeFocused();
  const results = page.locator('#csg-scenario-rows');
  await expect(results).toBeHidden();
  await salary.fill('2 500,01');
  await expect(results.locator('[data-csg-gain]').first()).toHaveText(/225,98/);
  await salary.fill('4 000,01');
  await expect(results.locator('[data-csg-gain]').last()).toHaveText(/146,89/);
  await salary.fill('16 020,00');
  await expect(page.locator('#csg-scenario-reference')).toHaveText(/1\s448,05/);
  await expect(results.locator('svg').first()).toHaveAttribute(
    'viewBox',
    '0 0 150000 750',
  );
  await salary.fill('16 020,01');
  await expect(results).toBeHidden();
  await expect(salary).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#csg-gross-error')).toHaveText(/s’arrête à/);
  await salary.fill('1e4');
  await expect(page.locator('#csg-gross-error')).toHaveText(/deux décimales/);
  await salary.fill('0');
  await expect(results).toBeVisible();
  await expect(salary).not.toHaveAttribute('aria-invalid');
  await expect(page.locator('#csg-scenario-reference')).toHaveText(/^0\s*€/);
  await expect(page).toHaveURL(/\/economie\/scenarios\/csg\/$/);
  expect(await browserState()).toEqual(initialState);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  expect(requests).toEqual([]);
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
    await expect(
      page.getByLabel('Salaire brut mensuel', { exact: true }),
    ).toBeHidden();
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
