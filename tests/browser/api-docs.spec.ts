import { testOrigin } from './origin';
import { test, expect } from '@playwright/test';

test('le guide agent et la description de l’API restent lisibles sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 780 },
  });
  const page = await context.newPage();
  try {
    await page.goto(`${testOrigin}/mcp/`);
    const guide = page.getByRole('link', {
      name: 'Guide de consultation pour les agents',
    });
    await guide.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/mcp\/documentation\/$/);
    await expect(page.locator('.dev-example pre')).toContainText(
      'polradar_search',
    );
    await expect(page.locator('.dev-example pre')).toContainText(
      'application/json, text/event-stream',
    );
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      await expect
        .poll(() =>
          page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        )
        .toBe(true);
    }
    await page.getByRole('link', { name: 'API HTTP et exports JSON' }).click();
    await expect(
      page.getByRole('heading', { name: 'API publique de Polradar' }),
    ).toBeVisible();
    await page.setViewportSize({ width: 320, height: 850 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    const pathname = await page
      .getByRole('link', { name: 'Télécharger la spécification OpenAPI' })
      .getAttribute('href');
    const spec = await (
      await page.request.get(new URL(pathname!, page.url()).href)
    ).json();
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.servers[0].url).toBe('https://polradar.fr/api/v1');
    await expect(page.locator('.dev-routes dt code')).toHaveText(
      Object.keys(spec.paths),
    );
    for (const path of Object.keys(spec.paths)) {
      expect(Object.keys(spec.paths[path]).sort()).toEqual(
        path === '/reponse' ? ['post'] : ['get', 'head', 'parameters'],
      );
    }
    const language = spec.paths['/mesures/{id}'].parameters.find(
      ({ name }: { name: string }) => name === 'language',
    );
    expect(language).toMatchObject({
      in: 'query',
      schema: { type: 'string', enum: ['fr', 'en'] },
    });
    expect(language.required ?? false).toBe(false);
    expect(spec.components.schemas.Fiche.properties.presentation).toMatchObject(
      {
        allOf: [
          { $ref: '#/components/schemas/DocumentPresentationAnglaise' },
          { properties: { language: { const: 'en' } } },
        ],
      },
    );
    expect(spec.paths['/reponse'].post.requestBody).toMatchObject({
      required: true,
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/QuestionDocumentaire' },
        },
      },
    });
    expect(spec.components.schemas.QuestionDocumentaire).toMatchObject({
      additionalProperties: false,
      oneOf: [{ required: ['question'] }, { required: ['requests'] }],
      properties: {
        question: { maxLength: 300 },
        requests: { minItems: 2, maxItems: 4 },
      },
    });
    expect(
      spec.components.schemas.ChiffreDocumentaire.properties,
    ).toMatchObject({
      repereSource: { type: 'string' },
      etatPreuve: { enum: ['source_non_attribuee', 'repere_ambigu'] },
    });
    expect(
      spec.components.schemas.ReponseDocumentaire.properties,
    ).toMatchObject({
      resultats: {
        maxItems: 12,
        items: {
          properties: {
            passagesComplementaires: {
              maxItems: 8,
              items: { $ref: '#/components/schemas/PassageDocumentaire' },
            },
            passagesTronques: { type: 'boolean' },
          },
        },
      },
      volets: { maxItems: 4 },
    });
    await page
      .getByRole('link', { name: 'Citer une paire via MCP' })
      .press('Enter');
    await expect(page).toHaveURL(/\/mcp\/documentation\/#amplitudes-radar$/);
    const explanation = page.locator('#amplitudes-radar');
    await expect(explanation).toContainText('enquêtes distinctes');
    const indicators = await page.request.get(
      new URL(
        (await explanation
          .getByRole('link', { name: 'jeu complet des indicateurs' })
          .getAttribute('href'))!,
        page.url(),
      ).href,
    );
    expect(indicators.ok()).toBe(true);
    expect((await indicators.json()).candidats.length).toBeGreaterThan(0);
    expect(
      await (
        await page.request.get(new URL('/llms.txt', page.url()).href)
      ).text(),
    ).toContain('/api/openapi.json');
  } finally {
    await context.close();
  }
});
