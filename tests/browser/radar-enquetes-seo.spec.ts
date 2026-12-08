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
    const links = await page
      .getByRole('list', { name: 'Enquêtes comparées' })
      .getByRole('link')
      .evaluateAll((anchors) =>
        anchors.map((anchor) => ({
          href: (anchor as HTMLAnchorElement).pathname,
          label: anchor.textContent!.trim(),
        })),
      );
    expect(links.length).toBeGreaterThan(1);
    expect(new Set(links.map(({ label }) => label)).size).toBe(links.length);
    const descriptions = new Set<string>();
    for (const { href, label } of links) {
      expect(href).toMatch(/^\/radar\/enquetes\/[a-z0-9-]+\/$/);
      expect((await page.goto(href))?.ok(), href).toBe(true);
      const canonical = `https://polradar.fr${href}`;
      const title = `${label} · Polradar`;
      await expect(page).toHaveTitle(title);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(label);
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
        /^https:\/\/polradar\.fr\/og\/sondages\.png/,
      );
      await expect(
        page.locator('meta[name="robots"][content*="noindex"]'),
      ).toHaveCount(0);
      expect(sitemap).toContain(`<loc>${canonical}</loc>`);
    }
    expect(descriptions.size).toBe(links.length);
    expect((await request.get('/og/sondages.png')).ok()).toBe(true);
  } finally {
    await context.close();
  }
});
