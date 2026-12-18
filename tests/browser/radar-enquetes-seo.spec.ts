import { expect, test } from '@playwright/test';

test('les enquêtes du Radar ont des pages canoniques partageables sans JavaScript', async ({
  browser,
  baseURL,
  request,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 850 },
  });
  try {
    const sitemapResponse = await request.get('/sitemap.xml');
    expect(sitemapResponse.ok()).toBe(true);
    const sitemap = await sitemapResponse.text();
    const page = await context.newPage();
    await page.goto('/radar/');
    const catalogueLink = page
      .locator('main')
      .getByRole('link', { name: /enquêtes/i })
      .and(page.locator('a[href="/radar/enquetes/"]'))
      .first();
    await catalogueLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/radar/enquetes/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Les scénarios de la présidentielle 2027',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    const surveys = page.getByRole('list', { name: 'Enquêtes comparées' });
    const mainLinks = surveys
      .getByRole('heading', { level: 2 })
      .getByRole('link');
    await expect(
      mainLinks.filter({ hasText: /16 noms.*Gabriel Attal/ }),
    ).toBeVisible();
    await expect(
      mainLinks
        .and(
          page.locator(
            'a[href="/radar/enquetes/opinionway-cnews-2026-11-25/#duels"]',
          ),
        )
        .filter({ hasText: /David Lisnard face à Marine Le Pen/ }),
    ).toBeVisible();
    await mainLinks.first().focus();
    await expect(mainLinks.first()).toBeFocused();
    const links = await mainLinks.evaluateAll((anchors) =>
      anchors.map((anchor) => {
        const { hash, pathname } = anchor as HTMLAnchorElement;
        return { hash, pathname, label: anchor.textContent!.trim() };
      }),
    );
    expect(links.length).toBeGreaterThan(1);
    expect(new Set(links.map(({ label }) => label)).size).toBe(links.length);
    const descriptions = new Set<string>();
    const titles = new Set<string>();
    for (const { hash, pathname } of links) {
      expect(pathname).toMatch(/^\/radar\/enquetes\/[a-z0-9-]+\/$/);
      expect(hash).toMatch(/^#(?:paire-[a-z0-9-]+|duels)$/);
      expect((await page.goto(pathname + hash))?.ok(), pathname).toBe(true);
      await expect(page.locator(hash)).toBeVisible();
      const canonical = `https://polradar.fr${pathname}`;
      const heading = await page.getByRole('heading', { level: 1 }).innerText();
      const title = `${heading} · Polradar`;
      titles.add(title);
      await expect(page).toHaveTitle(title);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        canonical,
      );
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
        'content',
        canonical,
      );
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        'content',
        title,
      );
      const description = page.locator('meta[name="description"]');
      await expect(description).toHaveAttribute(
        'content',
        /présidentielle 2027/,
      );
      const content = (await description.getAttribute('content'))!;
      await expect(
        page.locator('meta[property="og:description"]'),
      ).toHaveAttribute('content', content);
      descriptions.add(content);
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
        'content',
        /^https:\/\/polradar\.fr\/og\/section-radar-enquetes\.png/,
      );
      await expect(
        page.locator('meta[name="robots"][content*="noindex"]'),
      ).toHaveCount(0);
      expect(sitemap).toContain(`<loc>${canonical}</loc>`);
    }
    expect(titles.size).toBe(links.length);
    expect(descriptions.size).toBe(links.length);
    expect((await request.get('/og/section-radar-enquetes.png')).ok()).toBe(
      true,
    );
  } finally {
    await context.close();
  }
});

test('le fragment Harris historique mène à la même paire dans le Studio', async ({
  page,
}) => {
  const pair = 'paire-018e8fda7dc9111c17cbc583';
  await page.setViewportSize({ width: 433, height: 850 });
  const response = await page.goto('/radar/#' + pair);
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL('/radar/enquetes/harris-2026-12-02/#' + pair);
  const detail = page.locator('#' + pair);
  await expect(detail).toBeVisible();
  await expect(detail.getByText('Voir les preuves et les bases')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(433);
  const studio = detail.getByRole('link', { name: 'Ouvrir au Studio' });
  await studio.focus();
  await page.keyboard.press('Enter');
  const { sourceCommit } = await (await page.request.get('/build.json')).json();
  await expect(page).toHaveURL(
    '/studio/#radar-' + pair + '?revision=' + sourceCommit,
  );
  await expect(page.locator('#studio-item')).toHaveValue('radar-' + pair);
  await expect(page.locator('#studio-title')).toContainText('Harris');
});
