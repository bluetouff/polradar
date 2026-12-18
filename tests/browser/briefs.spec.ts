import { testOrigin } from './origin';
import { expect, test } from '@playwright/test';
import events from '../../src/data/events.json' with { type: 'json' };
import votes from '../../src/data/legislative-votes.json' with { type: 'json' };
import evolution from '../../src/data/proposal-evolution.json' with { type: 'json' };
import agenda from '../../src/data/campaign-agenda.json' with { type: 'json' };
import briefIllustrations from '../../src/data/brief-illustrations.json' with { type: 'json' };

test('les corrections et les références des brèves concordent avec l’export', async ({
  browser,
  request,
}) => {
  const response = await request.get(
    testOrigin + '/api/documentation/breves.json',
  );
  expect(response.ok()).toBe(true);
  const { items } = await response.json();
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    const elabe = items.find(
      ({ id }: { id: string }) => id === 'elabe-violence-climat-campagne',
    );
    const notice = elabe.sources.find(
      ({ id }: { id: string }) =>
        id === 'commission-sondages-notice-10408-page-6',
    );
    expect(notice.url).toMatch(
      /^https:\/\/www\.commission-des-sondages\.fr\/files\/notices\/.*#page=6$/,
    );
    expect(elabe.date).toBe('2026-12-03');
    await page.goto(testOrigin + '/breves/elabe-violence-climat-campagne/');
    await expect(
      page.getByRole('link', { name: 'Tableau des réponses, page 6' }),
    ).toHaveAttribute('href', notice.url);
    const source = page.locator(
      '[data-source-id="commission-sondages-notice-10408-page-6"]',
    );
    await expect(source.getByRole('link')).toHaveAttribute('href', notice.url);
    await expect(source).toContainText(notice.publisher);
    await expect(source.locator('time')).toHaveAttribute(
      'datetime',
      notice.checked,
    );

    const slug = 'veille-68d621ae05cf26a59faa';
    const capesterre = items.find(({ id }: { id: string }) => id === slug);
    expect(capesterre.evenement).toBe('2026-12-17');
    expect(capesterre.description).toMatch(
      /17 décembre 2026 à 19 h.*initialement 14 h.*calendrier affiche le 16 décembre/,
    );
    await page.goto(testOrigin + '/breves/' + slug + '/');
    await expect(page.locator('.brief-deck')).toHaveText(
      capesterre.description,
    );
    await expect(
      page.locator('[data-source-id="action-populaire-capesterre-20261217"] a'),
    ).toHaveAttribute('href', capesterre.sources[1].url);
  } finally {
    await context.close();
  }
});

test('la dernière page des brèves propose un lien de langue existant', async ({
  page,
  request,
}) => {
  await page.goto('/breves/');
  const numbers = page.locator('.catalog-pager a[href^="/breves/page/"]');
  const last = await numbers.evaluateAll((links) =>
    Math.max(
      ...links.map((link) => Number(link.getAttribute('href')?.split('/')[3])),
    ),
  );
  expect(last).toBeGreaterThan(1);
  await page.goto(`/breves/page/${last}/`);
  const translated = `/en/briefs/page/${last}/`;
  const exists = (await request.get(translated)).ok();
  await expect(
    page.getByRole('link', { name: 'English', exact: true }).first(),
  ).toHaveAttribute('href', exists ? translated : '/en/briefs/');
  const alternate = page.locator('head link[hreflang="en"]');
  if (exists) {
    await expect(alternate).toHaveAttribute(
      'href',
      'https://polradar.fr' + translated,
    );
  } else {
    await expect(alternate).toHaveCount(0);
  }
});

test('une brève illustrée affiche son dessin et possède sa propre carte de partage', async ({
  browser,
  request,
}) => {
  const slug = 'polony-cahier-doleances-ferroviaire';
  const descriptions: Record<string, string> = briefIllustrations;
  const artPath = '/illustrations/breves/' + slug + '.png';
  const cardPath = '/partage/breves/' + slug + '.png?v=noir-1';
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.goto(testOrigin + '/breves/' + slug + '/');
    const illustration = page.locator('article .brief-body > img');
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
      'https://polradar.fr/og/breves.png?v=noir-1',
    );
  } finally {
    await context.close();
  }
});

test('le premier paragraphe d’une brève tient à côté du dessin sans défilement', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    for (const width of [320, 1024]) {
      await page.setViewportSize({ width, height: 568 });
      await page.goto(testOrigin + '/breves/elabe-violence-climat-campagne/');
      await page.evaluate(() => document.fonts.ready);
      const layout = await page.locator('.brief-body').evaluate((body) => {
        const image = body.querySelector('img')!;
        const paragraph = body.querySelector('.prose p')!;
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        const lines = Array.from(range.getClientRects()).filter(
          (line) => line.width > 0,
        );
        const firstLine = lines[0];
        const visual = image.getBoundingClientRect();
        const nav = document.querySelector('.site-navigation');
        const viewportBottom =
          nav && getComputedStyle(nav).position === 'fixed'
            ? Math.min(window.innerHeight, nav.getBoundingClientRect().top)
            : window.innerHeight;
        return {
          floating: getComputedStyle(image).float,
          firstLineRight: firstLine.right,
          firstLineTop: firstLine.top,
          paragraphBottom: Math.max(...lines.map((line) => line.bottom)),
          imageLeft: visual.left,
          imageBottom: visual.bottom,
          imageWidth: visual.width,
          textWidth: body.getBoundingClientRect().width,
          documentWidth: document.documentElement.scrollWidth,
          scrollY: window.scrollY,
          viewportBottom,
        };
      });
      expect(layout.floating).toBe('right');
      expect(layout.firstLineRight).toBeLessThan(layout.imageLeft);
      expect(layout.firstLineTop).toBeLessThan(layout.imageBottom);
      expect(layout.firstLineTop).toBeGreaterThanOrEqual(0);
      expect(layout.paragraphBottom).toBeLessThanOrEqual(layout.viewportBottom);
      expect(layout.imageWidth).toBeLessThanOrEqual(layout.textWidth * 0.35);
      expect(layout.documentWidth).toBeLessThanOrEqual(width);
      expect(layout.scrollY).toBe(0);
    }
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
    ).toHaveCount(0);
    await expect(
      page
        .locator('.withdrawn-registry')
        .getByRole('link', { name: 'Marine Tondelier' }),
    ).toHaveAttribute('href', '/candidats/tondelier/');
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
    await page
      .locator('.candidate-briefs')
      .getByRole('link', { name: /François Ruffin retire sa candidature/ })
      .click();
    await expect(page.locator('article header time')).toHaveAttribute(
      'datetime',
      '2026-11-22',
    );
    const sources = page.locator('.article-sources');
    await expect(sources.locator('a')).toHaveCount(3);
    await expect(
      sources.locator(
        'a[href^="https://fr.linkedin.com/posts/francois-ruffin_"]',
      ),
    ).toHaveCount(1);
    await expect(
      sources.locator('a[href^="https://lcp.fr/actualites/francois-ruffin-"]'),
    ).toHaveCount(1);
    await expect(
      sources.locator(
        'a[href="https://www.youtube.com/watch?v=I7yZcMRwLAQ&t=85s"]',
      ),
    ).toBeVisible();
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

test('la recherche expose chaque scrutin autonome, dossier de votes, évolution, rendez-vous et brève à sa propre adresse', async ({
  request,
  page,
}) => {
  const result = await request.get('/api/recherche.json');
  expect(result.ok()).toBe(true);
  const entries = (await result.json()) as { type: string; url: string }[];
  await page.goto('/votes/');
  const individualVotes = await page
    .locator('main [id^="scrutin-"]')
    .evaluateAll((anchors) => anchors.map((a) => '/votes/#' + a.id));
  for (const [type, paths] of [
    [
      'vote',
      [
        ...votes.cases.map((v) => `/votes/dossiers/${v.id}/`),
        ...individualVotes,
      ],
    ],
    ['evolution', evolution.tracks.map((v) => '/evolution/#dossier=' + v.id)],
    ['agenda', agenda.events.map((e) => '/agenda/#' + e.id)],
  ] as const) {
    expect(
      entries
        .filter((entry) => entry.type === type)
        .map((entry) => entry.url)
        .sort(),
    ).toEqual([...paths].sort());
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
