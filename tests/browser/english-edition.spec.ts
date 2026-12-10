import { expect, test } from '@playwright/test';

test('pressing Enter on the English homepage carries the query to a same-origin POST', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({ status: 429 }),
  );
  for (const [question, answer] of [
    ['pension reform', true],
    ['inheritance tax', false],
  ] as const) {
    await page.goto('/en/');
    const field = page.getByRole('searchbox', {
      name: 'What would you like to find out?',
    });
    await expect(field).toBeEnabled();
    await field.fill(question);
    const action = page.getByRole('button', {
      name: answer ? 'Get a sourced answer' : 'Find documents',
    });
    await action.focus();
    await expect(action).toBeFocused();
    const response = page.waitForRequest(
      (request) => new URL(request.url()).pathname === '/api/v1/reponse',
    );
    await action.press('Enter');
    const request = await response;
    const url = new URL(page.url());
    expect(url.pathname).toBe('/en/search/');
    expect(url.search).toBe('');
    expect(new URLSearchParams(url.hash.slice(1)).get('q-local')).toBe(
      question,
    );
    expect(request.method()).toBe('POST');
    expect(request.postDataJSON()).toMatchObject({
      question,
      language: 'en',
      ...(answer ? {} : { mode: 'recherche', cursor: 'debut' }),
    });
    if (answer) expect(request.postDataJSON()).not.toHaveProperty('mode');
    await expect(
      page.getByRole('heading', { name: 'Too many requests' }),
    ).toBeFocused();
  }
});

test.describe('English explainer routes', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 740 } });

  test('read the inheritance explainer, its chart and French source edition', async ({
    page,
    request,
  }) => {
    await page.goto('/en/');
    await expect(page.getByRole('searchbox')).toBeHidden();
    await expect(
      page.getByRole('link', { name: 'Browse policy questions' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'All explainers' }).click();
    const data = await (await request.get('/api/presentations-en.json')).json();
    const articles = page.locator('main article');
    await expect(articles).toHaveCount(data.explainers.length);
    expect(data.explainers.length).toBeGreaterThan(20);
    const explainer = data.explainers.find(
      ({ id }: { id: string }) => id === 'droits-de-succession',
    );
    expect(explainer).toMatchObject({
      originalUrl: '/dossiers/droits-de-succession/',
      url: '/en/explainers/droits-de-succession/',
      originalVersion: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    await page
      .getByRole('link', { name: explainer.title, exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      explainer.title,
    );
    await expect(
      page.getByRole('img', { name: /allowance covers €100,000/ }),
    ).toBeVisible();
    await expect(
      page.locator('[data-source-id="service-public-droits-succession"] a'),
    ).toHaveAttribute(
      'href',
      explainer.sources.find(
        ({ id }: { id: string }) => id === 'service-public-droits-succession',
      ).url,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await page
      .getByRole('link', { name: 'Try Polradar’s inheritance tax calculator' })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      /inheritance tax/i,
    );
    await page.goBack();
    await page.getByRole('link', { name: 'Français', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr' + explainer.url);
  });
});
