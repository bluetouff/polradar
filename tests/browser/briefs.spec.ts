import { testOrigin } from './origin';
import { expect, test } from '@playwright/test';
import events from '../../src/data/events.json' with { type: 'json' };
import votes from '../../src/data/legislative-votes.json' with { type: 'json' };
import evolution from '../../src/data/proposal-evolution.json' with { type: 'json' };
import agenda from '../../src/data/campaign-agenda.json' with { type: 'json' };
import briefIllustrations from '../../src/data/brief-illustrations.json' with { type: 'json' };

test('une brève illustrée affiche son dessin et possède sa propre carte de partage', async ({
  browser,
  request,
}) => {
  const slug = 'polony-cahier-doleances-ferroviaire';
  const descriptions: Record<string, string> = briefIllustrations;
  const artPath = '/illustrations/breves/' + slug + '.png';
  const cardPath = '/partage/breves/' + slug + '.png';
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.goto(testOrigin + '/breves/' + slug + '/');
    const illustration = page.locator('article > header + img');
    await expect(illustration).toBeVisible();
    await expect(illustration).toHaveAttribute('src', artPath);
    await expect(illustration).toHaveAttribute('alt', descriptions[slug]);
    await expect(illustration).toHaveJSProperty('naturalWidth', 840);
    await expect(illustration).toHaveJSProperty('naturalHeight', 460);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);

    const card = 'https://polradar.fr' + cardPath;
    for (const selector of [
      'meta[property="og:image"]',
      'meta[property="og:image:secure_url"]',
      'meta[name="twitter:image"]',
    ]) {
      await expect(page.locator(selector)).toHaveAttribute('content', card);
    }
    const title = await page.locator('article h1').innerText();
    await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute(
      'content',
      title + ' · Polradar',
    );
    for (const selector of [
      'meta[property="og:image:alt"]',
      'meta[name="twitter:image:alt"]',
    ]) {
      await expect(page.locator(selector)).toHaveAttribute(
        'content',
        descriptions[slug],
      );
    }
    await expect(
      page.locator('meta[property="og:image:width"]'),
    ).toHaveAttribute('content', '1200');
    await expect(
      page.locator('meta[property="og:image:height"]'),
    ).toHaveAttribute('content', '630');
    const response = await request.get(cardPath);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('image/png');

    await page.goto(testOrigin + '/breves/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://polradar.fr/og/breves.png',
    );
  } finally {
    await context.close();
  }
});

test('la brève et son export distinguent les dates de l’annonce, du rendez-vous et de publication', async ({
  request,
  page,
}) => {
  const id = 'veille-ff5018354e92a975326f';
  const response = await request.get('/api/documentation/breves.json');
  expect(response.ok()).toBeTruthy();
  const { items } = await response.json();
  expect(items.find((row: { id: string }) => row.id === id)).toMatchObject({
    date: '2026-11-24',
    dateDocumentaire: '2026-11-23',
    typeDateDocumentaire: 'publication',
    evenement: '2026-12-11',
  });
  expect(
    items.find(
      (row: { id: string }) =>
        row.id === 'dupont-aignan-plan-agricole-novembre',
    ),
  ).toMatchObject({ dateDocumentaire: '2026-11-19', evenement: null });

  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(`/breves/${id}/`);
  await expect(page.locator('article header time')).toHaveAttribute(
    'datetime',
    '2026-11-24',
  );
  await expect(
    page.getByText(/Date annoncée de l’événement/).locator('time'),
  ).toHaveAttribute('datetime', '2026-12-11');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('le retrait quitte les candidatures en cours et conserve le dossier et la brève sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.goto(`${testOrigin}/candidats/`);
    await expect(
      page.locator('#candidate-list a[href="/candidats/ruffin/"]'),
    ).toHaveCount(0);
    await expect(
      page.locator('#candidate-list a[href="/candidats/tondelier/"]'),
    ).toHaveCount(1);
    await expect(
      page.locator('#candidate-list a[href="/candidats/villepin/"]'),
    ).toHaveCount(1);
    await page
      .locator('.withdrawn-registry')
      .getByRole('link', { name: 'François Ruffin' })
      .click();
    await expect(page.locator('.profile-status')).toHaveText(
      'Candidature retirée',
    );
    await page.locator('.candidate-briefs a').click();
    await expect(page.locator('article header time')).toHaveAttribute(
      'datetime',
      '2026-11-22',
    );
    await expect(page.locator('.article-sources a')).toHaveCount(2);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute(
      'content',
      'article',
    );
    await page.locator('.breadcrumbs a').click();
    await expect(page.locator('h1')).toHaveText('Brèves de campagne');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await context.close();
  }
});

test('la recherche expose chaque dossier de votes, évolution, rendez-vous et brève à sa propre adresse', async ({
  request,
  page,
}) => {
  const result = await request.get('/api/recherche.json');
  expect(result.ok()).toBe(true);
  const entries = (await result.json()) as { type: string; url: string }[];
  for (const [type, paths] of [
    ['vote', votes.cases.map((v) => `/votes/dossiers/${v.id}/`)],
    ['evolution', evolution.tracks.map((v) => '/evolution/#dossier=' + v.id)],
    ['agenda', agenda.events.map((e) => '/agenda/#' + e.id)],
  ] as const) {
    expect(
      entries
        .filter((entry) => entry.type === type)
        .map((entry) => entry.url)
        .sort(),
    ).toEqual(paths.sort());
  }
  expect(entries.filter((e) => e.type === 'breve').map((e) => e.url)).toContain(
    '/breves/francois-ruffin-retrait/',
  );
  const feed = await request.get('/rss/candidats/ruffin.xml');
  expect(await feed.text()).toContain('/breves/francois-ruffin-retrait/');
  const briefsFeed = await request.get('/breves/rss.xml');
  expect(briefsFeed.ok()).toBe(true);
  const xml = await briefsFeed.text();
  const news = entries.filter((entry) => entry.type === 'breve');
  expect(xml.match(/<item>/g)).toHaveLength(news.length);
  await page.goto('/breves/');
  expect(
    await page.evaluate((feed) => {
      const doc = new DOMParser().parseFromString(feed, 'application/xml');
      return {
        errors: doc.querySelectorAll('parsererror').length,
        links: [...doc.querySelectorAll('item > link')].map(
          (item) => item.textContent,
        ),
      };
    }, xml),
  ).toMatchObject({
    errors: 0,
    links: expect.arrayContaining([
      'https://polradar.fr/breves/nis2-retour-au-senat/',
      'https://polradar.fr/breves/retraites-lepen-texte-24-novembre/',
    ]),
  });
  for (const article of news) {
    expect(xml).toContain(
      '<link>https://polradar.fr' + article.url + '</link>',
    );
  }
  expect(
    events.some(
      (e) =>
        e.id === 'ruffin-retrait-presidentielle' && e.date === '2026-11-21',
    ),
  ).toBe(true);
});
