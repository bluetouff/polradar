import { test, expect } from '@playwright/test';

test('La semaine de campagne reste lisible et son flux pointe sur une édition datée sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 820 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/presse/semaine/');
    const path = '/presse/semaine/2026-12-15/';
    const feed = await context.request.get('/presse/semaine/rss.xml');
    expect(feed.status()).toBe(200);
    // La prévisualisation statique choisit le type XML d’après l’extension.
    expect(feed.headers()['content-type']).toMatch(
      /^(?:application\/(?:rss\+xml|xml)|text\/xml)(?:;|$)/i,
    );
    await expect(
      page.locator(
        'head link[rel="alternate"][href="/presse/semaine/rss.xml"]',
      ),
    ).toHaveAttribute('type', 'application/rss+xml');
    const contenu = await page.evaluate(
      (xml) => {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        return {
          valide: !doc.querySelector('parsererror'),
          version: doc.documentElement.getAttribute('version'),
          type: doc
            .getElementsByTagNameNS('http://www.w3.org/2005/Atom', 'link')[0]
            ?.getAttribute('type'),
          liens: Array.from(
            doc.querySelectorAll('rss > channel > item > guid'),
            (el) => el.textContent,
          ),
        };
      },
      await feed.text(),
    );
    expect(contenu).toEqual({
      valide: true,
      version: '2.0',
      type: 'application/rss+xml',
      liens: expect.arrayContaining(['https://polradar.fr' + path]),
    });
    await page.locator('article.qs a[href="' + path + '"]').click();
    await expect(page.locator('.revue h1')).toContainText(
      'Mélenchon et Lisnard',
    );
    await expect(page.locator('.rubrique h3')).toHaveCount(4);
    await expect(page.locator('.rubrique li time')).toHaveCount(11);
    await page.locator('.rubrique summary').first().press('Enter');
    await expect(page.locator('.rubrique details').first()).toContainText(
      '2:46',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await page.goto('/presse/citations/');
    const { citations } = await (
      await context.request.get('/api/radar/citations.json')
    ).json();
    expect(citations.length).toBeGreaterThan(0);
    const available = citations.filter(
      (c: { rectification: boolean }) => !c.rectification,
    );
    const rows = page.locator('section[id^="cite-"]');
    await expect(rows).toHaveCount(available.length);
    if (!available.length) {
      await expect(
        page.getByText('Aucune citation disponible pour la reprise.'),
      ).toBeVisible();
      await expect(page.locator('main [data-version] textarea')).toHaveCount(0);
      await page.locator('#semaine summary').press('Enter');
      await expect(
        page.locator('#semaine p').filter({ hasText: 'Reprise suspendue.' }),
      ).toHaveCount(citations.length);
      return;
    }
    const row = rows.first();
    await expect(row.locator('[data-version="figee"] textarea')).toHaveCount(1);
    await row
      .getByText('Intégrer la figure actualisée', { exact: true })
      .press('Enter');
    await expect(
      row.locator('[data-version="actualisee"] textarea'),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('Le choix au clavier actualise le visuel, le crédit et le code à copier', async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-write', 'clipboard-read'], {
    origin: baseURL!,
  });
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto('/presse/citations/');
  const preview = await context.newPage();
  const rows = page.locator('section[id^="cite-"]');
  for (const row of await rows.all()) {
    const frozen = row.getByRole('radio', { name: 'Édition figée' });
    const current = row.getByRole('radio', { name: 'Édition actualisée' });
    const initial = await row.locator('img').getAttribute('src');
    const path =
      '/presse/citations/' + (await row.getAttribute('id')) + '/actualise.svg';
    await frozen.press('ArrowRight');
    await expect(current).toBeFocused();
    await expect(current).toBeChecked();
    await expect(row.locator('img')).toHaveAttribute('src', path);
    await expect(row.locator('[data-radio]')).toBeHidden();
    await row
      .getByText('Intégrer la figure actualisée', { exact: true })
      .press('Enter');
    await row.locator('[data-copy=actualise]').click();
    const html = await page.evaluate(() => navigator.clipboard.readText());
    expect(html).toContain('https://polradar.fr' + path);
    expect(html).toContain('#verification');
    expect(html).not.toContain('base64');
    await preview.goto(path);
    await expect(preview.locator('svg desc')).toHaveText(
      (await row.locator('img').getAttribute('alt'))!,
    );
    expect(
      await preview.locator('text').evaluateAll((nodes) =>
        nodes
          .filter((node) => {
            const r = node.getBoundingClientRect();
            return r.left < 0 || r.top < 0 || r.right > 440 || r.bottom > 397;
          })
          .map((n) => n.textContent),
      ),
    ).toEqual([]);
    await current.press('ArrowLeft');
    await expect(row.locator('img')).toHaveAttribute('src', initial!);
    await expect(row.locator('[data-radio]')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  await preview.close();
});
