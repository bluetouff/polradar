import { expect, test } from '@playwright/test';

const english = '/en/simulators/inheritance-tax/';
const original = '/economie/simulateurs/successions/';
const revision = 'a'.repeat(40);

test('inheritance tax leads to the English calculator in both search modes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const search = page.getByRole('textbox', {
    name: 'Question or search terms',
  });
  const mode = page.getByRole('combobox', { name: 'Search type' });
  const searchModes: string[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.question).toBe('inheritance tax');
    expect(body.language).toBe('en');
    searchModes.push(body.mode ?? 'answer');
    const catalogue = body.mode === 'recherche';
    await route.fulfill({
      json: {
        revisionDuSite: revision,
        donnees: {
          etat: 'documente',
          couverture: { total: 1 },
          presentation: {
            language: 'en',
            title: catalogue ? 'Document search' : 'Documented proposals',
          },
          resultats: catalogue
            ? [
                {
                  id: 'outil-economie-simulateurs-successions',
                  titre: 'Droits de succession',
                  statut: 'simulateur',
                  url: 'https://polradar.fr' + original,
                },
              ]
            : [],
        },
      },
    });
  });
  await page.goto('/en/search/');
  await search.fill('inheritance tax');
  await search.press('Enter');
  const calculator = page.getByRole('link', {
    name: 'Use the inheritance tax calculator',
  });
  await expect(calculator).toBeVisible();
  await mode.selectOption('recherche');
  await search.press('Enter');
  const card = page
    .getByRole('article')
    .filter({ hasText: 'French inheritance tax calculator' });
  await expect(card).toBeVisible();
  await expect(
    card.getByRole('link', { name: 'Open record (French)' }),
  ).toHaveAttribute('href', original);
  const open = card.getByRole('link', { name: 'Open the English calculator' });
  await open.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(english + '$'));
  expect(searchModes).toEqual(['answer', 'recherche']);
  const input = page.getByRole('textbox', { name: /Net share inherited/ });
  const baseline = page.locator('[data-simulator-amount]').first();
  await expect(baseline).toHaveText('€8,194.35');
  await expect(
    page.getByText('Cannot be quantified', { exact: true }),
  ).toBeVisible();
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.method());
  });
  await input.fill('150,00');
  await input.press('Enter');
  await expect(page.getByRole('alert')).toContainText(
    'enter a value from 0 to 20,000,000',
  );
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(input).toBeFocused();
  await input.fill('100,000');
  await input.press('Enter');
  await expect(baseline).toHaveText('€0');
  await expect(input).not.toHaveAttribute('aria-invalid');
  await input.fill('150,000');
  await input.press('Enter');
  await expect(baseline).toHaveText('€8,194.35');
  expect(writes).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expect(
    page.getByRole('heading', { name: 'How the calculator works' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: 'French tax authority · Inheritance tax bands',
    }),
  ).toHaveAttribute('href', /^https:\/\/www\.impots\.gouv\.fr\//);
});

test('the example is readable without scripts and pairs with the French page and the public export', async ({
  browser,
  baseURL,
  request,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto(english);
    await expect(page.locator('[data-household]')).toBeHidden();
    await expect(page.locator('[data-simulator-amount]').first()).toHaveText(
      '€8,194.35',
    );
    await expect(
      page.locator('link[rel="alternate"][hreflang="fr"]'),
    ).toHaveAttribute('href', 'https://polradar.fr' + original);
    await page.goto(original);
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr' + english);
    const published = await (
      await request.get('/api/presentations-en.json')
    ).json();
    expect(published.simulators).toContainEqual(
      expect.objectContaining({
        id: 'outil-economie-simulateurs-successions',
        originalUrl: original,
        url: english,
      }),
    );
  } finally {
    await context.close();
  }
});
