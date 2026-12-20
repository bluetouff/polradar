import { test, expect } from '@playwright/test';

test('les dépôts et les rôles sénatoriaux se consultent sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 850 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/votes/archives/');
    await page
      .getByRole('link', {
        name: 'Consulter aussi les textes et rapports du Sénat',
      })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Textes et rapports du Sénat',
    );
    await page.getByRole('link', { name: 'Rapports et avis' }).click();
    const report = page.locator('article').filter({
      has: page.getByRole('heading', {
        name: "La neutralité de l'Internet",
        exact: true,
      }),
    });
    await expect(report).toContainText('Bruno Retailleau');
    await expect(report).toContainText('signataire');
    await expect(
      report.getByRole('link', { name: 'Document du Sénat n° 302' }),
    ).toHaveAttribute('href', 'https://www.senat.fr/rap/r10-302/r10-302.html');
    await page.getByRole('link', { name: 'Tous les documents' }).click();
    await page.getByRole('link', { name: 'Propositions de loi' }).click();
    await page.getByRole('link', { name: 'Page suivante' }).click();
    await expect(page).toHaveURL(
      /\/votes\/textes-senat\/propositions-de-loi\/2\/#documents$/,
    );
    await expect(page.locator('#documents article')).toHaveCount(24);
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    const response = await page.request.get('/api/parlement/textes-senat.json');
    expect(response.ok()).toBe(true);
    expect((await response.json()).documents).toHaveLength(334);
  } finally {
    await context.close();
  }
});

test('English Senate documents retain the French layout, original title and correct filing source', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 850 },
  });
  try {
    const french = await context.newPage();
    const english = await context.newPage();
    await Promise.all([
      french.goto('/votes/textes-senat/propositions-de-loi/10/'),
      english.goto('/en/votes/senate-documents/propositions-de-loi/10/'),
    ]);
    const cards = (page: typeof english) =>
      page.locator('#documents article').evaluateAll((rows) =>
        rows.map((row) => ({
          id: row.id,
          layout: Array.from(
            row.children,
            (node) => node.tagName + '.' + node.className,
          ),
          source: row.querySelector('a.parl-source')?.getAttribute('href'),
        })),
      );
    expect(await cards(english)).toEqual(await cards(french));

    const filing = english.locator('#senat-texte-1708');
    await expect(
      filing.getByRole('link', { name: 'Official filing record for No. 493' }),
    ).toHaveAttribute(
      'href',
      'https://www.senat.fr/seances/s199806/s19980611/sc19980611088.html',
    );
    const election = english.locator('#senat-texte-1709');
    await expect(election.getByRole('heading', { level: 2 })).toHaveText(
      'Election of National Assembly members and departmental councillors',
    );
    await election
      .getByText('Original French title', { exact: true })
      .press('Enter');
    await expect(election.locator('details[open] [lang="fr"]')).toContainText(
      'élection des conseillers généraux',
    );
    await expect(english.locator('head link[hreflang="fr"]')).toHaveAttribute(
      'href',
      'https://polradar.fr/votes/textes-senat/propositions-de-loi/10/',
    );
    await english.getByRole('link', { name: 'Next page' }).press('Enter');
    await expect(
      english.locator('#senat-texte-41304').getByRole('link', {
        name: 'Senate document No. 447 (PDF)',
      }),
    ).toHaveAttribute(
      'href',
      'https://www.senat.fr/leg/1990-1991/i1990_1991_0447.pdf',
    );
    expect(
      await english.locator('html').evaluate((node) => node.scrollWidth),
    ).toBe(320);
  } finally {
    await context.close();
  }
});
