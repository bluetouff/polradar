import { expect, test } from '@playwright/test';
import budgets from '../../src/data/programme-budgets.json' with { type: 'json' };
import versions from '../../src/data/versions.json' with { type: 'json' };

test('les principales rubriques ont des titres et descriptions distincts', async ({
  page,
}) => {
  const descriptions = new Set<string>();
  const titles = new Set<string>();
  for (const route of [
    '/',
    '/candidats/',
    '/sondages/',
    '/themes/',
    '/reperes/',
    '/comparer/',
    '/questions/',
    '/budget-programmes/',
    '/dossiers/',
    '/mesures/',
  ]) {
    await page.goto(route);
    await expect(page).toHaveTitle(/présidentielle 2027.* · Polradar$/i);
    const description = page.locator('meta[name="description"]');
    await expect(description).toHaveAttribute('content', /\S/);
    const content = (await description.getAttribute('content'))!;
    await expect(
      page.locator('meta[property="og:description"]'),
    ).toHaveAttribute('content', content);
    expect(descriptions.has(content), route).toBe(false);
    descriptions.add(content);
    const title = await page.title();
    expect(titles.has(title), route).toBe(false);
    titles.add(title);
  }
});

test('les trois pages Retraites sont reliées au clavier sur mobile sans JavaScript', async ({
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
    await page.goto('/');
    const overview = page
      .locator('.theme-register')
      .getByRole('link', { name: /^Retraites/ });
    await overview.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/themes/retraites/');

    const themeNav = page.getByRole('navigation', {
      name: 'Approfondir les retraites',
    });
    await expect(
      themeNav.getByRole('link', { name: /par génération/ }),
    ).toHaveAttribute('href', '/comparer/retraites/');
    await themeNav.getByRole('link', { name: /Âge de départ/ }).click();
    await expect(page).toHaveURL('/questions/retraites-conditions-depart/');

    const questionNav = page.getByRole('navigation', {
      name: 'Explorer cette question',
    });
    await expect(
      questionNav.getByRole('link', { name: /Toutes les propositions/ }),
    ).toHaveAttribute('href', '/themes/retraites/');
    await questionNav.getByRole('link', { name: /par génération/ }).click();
    await expect(page).toHaveURL('/comparer/retraites/');

    const comparisonNav = page.getByRole('navigation', {
      name: 'Approfondir les retraites',
    });
    await expect(
      comparisonNav.getByRole('link', { name: /Âge de départ/ }),
    ).toHaveAttribute('href', '/questions/retraites-conditions-depart/');
    await comparisonNav
      .getByRole('link', { name: /Dossier thématique sur les retraites/ })
      .click();
    await expect(page).toHaveURL('/themes/retraites/');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  } finally {
    await context.close();
  }
});

test('le sitemap réserve lastmod aux dates éditoriales documentées', async ({
  page,
  request,
}) => {
  const response = await request.get('/sitemap.xml');
  expect(response.ok()).toBe(true);
  const sitemap = await page.evaluate(
    (source) => {
      const xml = new DOMParser().parseFromString(source, 'application/xml');
      if (xml.querySelector('parsererror'))
        throw new Error('Sitemap XML invalide');
      return Object.fromEntries(
        [...xml.querySelectorAll('url')].map((entry) => [
          entry.querySelector('loc')!.textContent,
          entry.querySelector('lastmod')?.textContent ?? null,
        ]),
      );
    },
    await response.text(),
  );

  const knownVersion = versions.find(
    ({ id }) => id === 'durif-deforestation-v1',
  )!;
  expect(sitemap['https://polradar.fr/budget-programmes/']).toBe(
    budgets.checked,
  );
  expect(sitemap['https://polradar.fr/mesures/durif-deforestation/']).toBe(
    knownVersion.recordedAt,
  );
  expect(sitemap['https://polradar.fr/en/records/durif-deforestation/']).toBe(
    knownVersion.recordedAt,
  );
  expect(sitemap['https://polradar.fr/en/records/melenchon-education-1/']).toBe(
    sitemap['https://polradar.fr/mesures/melenchon-education-1/'],
  );
  expect(sitemap['https://polradar.fr/dossiers/indexation-pensions/']).toMatch(
    /^\d{4}-\d{2}-\d{2}$/,
  );
  expect(
    sitemap['https://polradar.fr/mesures/melenchon-fiscalite-2/'],
  ).toBeNull();
  expect(
    sitemap['https://polradar.fr/en/records/melenchon-fiscalite-2/'],
  ).toBeNull();
  expect(sitemap['https://polradar.fr/themes/retraites/']).toBeNull();
  expect(sitemap['https://polradar.fr/recherche/']).toBeUndefined();
  expect(sitemap['https://polradar.fr/404.html']).toBeUndefined();
});

test('la page d’accueil nomme le site et la fiche décrit sa propre URL', async ({
  page,
}) => {
  for (const [path, type] of [
    ['/', 'WebSite'],
    ['/mesures/attal-csg-salaires/', 'WebPage'],
  ]) {
    await page.goto(path);
    const item = page.locator('html[itemscope]');
    await expect(item).toHaveAttribute(
      'itemtype',
      'https://schema.org/' + type,
    );
    await expect(item.locator('[itemprop=url]')).toHaveAttribute(
      'content',
      'https://polradar.fr' + path,
    );
    await expect(item.locator('[itemprop=description]')).toHaveAttribute(
      'content',
      /\S/,
    );
    if (type === 'WebSite')
      await expect(item.locator('[itemprop=name]')).toHaveAttribute(
        'content',
        'Polradar',
      );
    else
      expect(await item.locator('[itemprop=name]').textContent()).toMatch(
        /CSG/i,
      );
  }
  await page.goto('/recherche/');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute(
    'content',
    /noindex/,
  );
});

test('les exports identifient le créateur du jeu et conservent les droits documentés', async ({
  page,
  request,
}) => {
  const dcatResponse = await request.get('/api/catalogue-dcat.json');
  expect(dcatResponse.ok()).toBe(true);
  const dcat = await dcatResponse.json();
  await page.goto('/donnees/');
  const datasets = page.locator(
    'section[itemtype="https://schema.org/Dataset"]',
  );
  await expect(datasets).toHaveCount(dcat['dcat:dataset'].length);
  for (const entry of dcat['dcat:dataset']) {
    const dataset = page.locator(`#${entry['dct:identifier']}`);
    const name = entry['dct:creator']['foaf:name'];
    expect(name).toMatch(/\S/);
    await expect(
      dataset.locator('[itemprop="creator"] [itemprop="name"]'),
    ).toHaveText(name);
    const license = entry['dcat:distribution'][0]['dct:license'];
    if (license)
      await expect(dataset.locator('[itemprop="license"]')).toHaveAttribute(
        'href',
        license['@id'],
      );
    else {
      await page.goto('/donnees/#' + entry['dct:identifier']);
      await dataset.locator('summary').click();
      await expect(dataset.locator('[itemprop="license"]')).toHaveCount(0);
      await expect(
        dataset.getByRole('link', { name: 'Conditions des producteurs' }),
      ).toHaveAttribute('href', '/licences/#tiers');
    }
  }
  await expect(
    page.locator('#registre-assemblee [itemprop="creator"]'),
  ).toHaveText('Assemblée nationale');
});

test('la recherche peut faire lire son noindex sans ouvrir les variantes à Googlebot', async ({
  request,
}) => {
  const response = await request.get('/robots.txt');
  expect(response.ok()).toBe(true);
  const robots = await response.text();
  expect(robots).toContain('Disallow: /stats/');
  expect(robots).toContain('Disallow: /recherche/\nAllow: /recherche/$\n');
});

test('les flux éditoriaux français et anglais renvoient à des articles originaux', async ({
  page,
  request,
}) => {
  for (const [language, feed] of [
    ['fr', '/publications.xml'],
    ['en', '/en/publications.xml'],
  ]) {
    const response = await request.get(feed);
    expect(response.ok()).toBe(true);
    const entries = await page.evaluate(
      (source) => {
        const xml = new DOMParser().parseFromString(source, 'application/xml');
        if (xml.querySelector('parsererror'))
          throw new Error('Flux RSS invalide');
        return [...xml.querySelectorAll('item')].map((item) => ({
          link: item.querySelector('link')?.textContent,
          guid: item.querySelector('guid')?.textContent,
          date: item.getElementsByTagNameNS(
            'http://purl.org/dc/elements/1.1/',
            'date',
          )[0]?.textContent,
          language: xml.querySelector('language')?.textContent,
        }));
      },
      await response.text(),
    );
    expect(entries.length).toBeGreaterThan(0);
    expect(new Set(entries.map(({ guid }) => guid)).size).toBe(entries.length);
    for (const entry of entries) {
      expect(entry.link).toBe(entry.guid);
      expect(entry.language).toBe(language);
      expect(entry.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entry.link).toMatch(
        language === 'fr'
          ? /^https:\/\/polradar\.fr\/(breves|dossiers)\/[^/]+\/$/
          : /^https:\/\/polradar\.fr\/en\/(briefs|explainers)\/[^/]+\/$/,
      );
    }

    const articleUrl = entries.find(({ link }) =>
      link?.includes(language === 'fr' ? '/breves/' : '/en/briefs/'),
    )!.link!;
    await page.goto(new URL(articleUrl).pathname);
    await expect(page.locator('head > link[rel="canonical"]')).toHaveCount(1);
    await expect(page.locator('head > link[rel="canonical"]')).toHaveAttribute(
      'href',
      articleUrl,
    );
    const json = await page
      .locator('head > script[type="application/ld+json"]')
      .textContent();
    const article = JSON.parse(json!);
    expect(article.url).toBe(articleUrl);
    expect(article.mainEntityOfPage['@id']).toBe(articleUrl);
    expect(article.publisher['@id']).toBe('https://polradar.fr/#publisher');
    expect(article.datePublished).toBe(
      entries.find(({ link }) => link === articleUrl)?.date,
    );
    expect(article.inLanguage).toBe(language);
  }
});

test('les anciennes pages de notices renvoient à une page existante lorsqu’elles ont disparu', async ({
  request,
}) => {
  const map = await (await request.get('/sitemap.xml')).text();
  for (const base of ['/sondages/notices/', '/en/polls/notices/']) {
    for (let page = 2; page <= 8; page++) {
      const previous = base + 'identifiee/page/' + page + '/';
      const response = await request.get(previous);
      expect(response.ok()).toBe(true);
      const body = await response.text();
      const refresh = body.match(
        /http-equiv="refresh" content="0;url=([^"]+)"/,
      );
      const destination = refresh?.[1] ?? previous;
      expect(destination.startsWith(base + 'identifiee/')).toBe(true);
      expect(body).toContain(
        'rel="canonical" href="https://polradar.fr' + destination + '"',
      );
      if (refresh) {
        expect((await request.get(destination)).ok()).toBe(true);
        expect(map).not.toContain(
          '<loc>https://polradar.fr' + previous + '</loc>',
        );
        expect(body).toContain('name="robots" content="noindex');
      } else {
        expect(map).toContain('<loc>https://polradar.fr' + previous + '</loc>');
      }
      expect(map).toContain(
        '<loc>https://polradar.fr' + destination + '</loc>',
      );
    }
  }
});

test('les sondages relient le Studio au clavier sur un petit mobile', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const polls = page
      .getByRole('navigation', { name: 'Par où commencer' })
      .getByRole('link', { name: /^Sondages de la présidentielle 2027/ });
    await polls.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/sondages/');
    await expect(page).toHaveTitle(
      'Sondages de la présidentielle 2027 · Polradar',
    );
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Sondages de la présidentielle 2027',
    );
    const latest = page.getByRole('link', {
      name: 'Dernières enquêtes documentées',
    });
    await latest.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/sondages/#publications-enquetes');
    await expect(page.locator('#publications-enquetes summary')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    const studio = page
      .getByRole('navigation', { name: 'Méthodes et archives des sondages' })
      .getByRole('link', { name: 'Exporter un graphique de sondage' });
    await expect(studio).toBeVisible();
    await studio.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL('/studio/');
    await expect(
      page.getByRole('heading', { name: 'Studio graphique' }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  } finally {
    await context.close();
  }
});

test('le calendrier anglais et son équivalent français sont accessibles sans script à 320 × 568', async ({
  browser,
  baseURL,
  request,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  const page = await context.newPage();
  const url = 'https://polradar.fr/en/election-calendar/';
  try {
    await page.goto('/en/');
    await page
      .getByRole('link', {
        name: 'Election calendar and deadlines',
        exact: true,
      })
      .click();
    await expect(page).toHaveURL(/\/en\/election-calendar\/$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      url,
    );
    await expect(
      page.locator('link[rel="alternate"][hreflang="fr"]'),
    ).toHaveAttribute('href', 'https://polradar.fr/reperes/');
    await expect(
      page.getByRole('region', { name: 'Polling dates' }).locator('time'),
    ).toHaveText(['11 April 2027', '25 April 2027', '10 April', '24 April']);
    await expect(
      page.getByRole('link', { name: 'Élysée announcement' }),
    ).toHaveAttribute(
      'href',
      'https://www.elysee.fr/emmanuel-macron/2026/12/23/communique-de-presse-1',
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /11 April 2027 and 25 April 2027/,
    );
    await expect(page.locator('main')).not.toContainText(
      /12 March|26 March|\b5 April|18 April|2 May/,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await page
      .getByRole('link', { name: 'Election calendar in French' })
      .click();
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', url);

    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.ok()).toBe(true);
    expect(await sitemap.text()).toContain(`<loc>${url}</loc>`);
  } finally {
    await context.close();
  }
});

test('les lectures complémentaires relient les fiches et les outils qui les éclairent', async ({
  page,
}) => {
  await page.goto('/candidats/lisnard/');
  await page
    .getByRole('link', {
      name: 'La position de David Lisnard sur l’aide à l’Ukraine',
    })
    .click();
  await expect(page.locator('#candidat-lisnard')).toBeVisible();

  await page.goto('/mesures/lisnard-soutenir-ukraine-livraisons-materiel/');
  await page
    .getByRole('link', {
      name: 'Ukraine : ce que David Lisnard dit de l’envoi de troupes au combat',
    })
    .click();
  await expect(page).toHaveURL(
    /\/mesures\/lisnard-nov29-ukraine-distinguer-soutien-troupes-combat\/$/,
  );

  await page.goto('/mesures/lisnard-age-legal-retraite-65-ans/');
  await expect(
    page.getByRole('link', {
      name: 'Comparer les âges de départ et le droit en vigueur par génération',
    }),
  ).toHaveAttribute('href', '/comparer/retraites/');

  await page.goto('/questions/logement-obligations-parc-social/');
  await page
    .getByRole('link', {
      name: /Comparer les propositions sur le financement des HLM/,
    })
    .click();
  await expect(
    page.getByRole('link', {
      name: /Vérifier les obligations de logement social et les chiffres de ma commune/,
    }),
  ).toHaveAttribute('href', '/questions/logement-obligations-parc-social/');

  await page.goto('/radar/');
  await page
    .getByRole('link', {
      name: 'Comparer les scénarios à liste de candidats identique',
    })
    .click();
  await expect(
    page.getByRole('link', {
      name: 'Suivre l’évolution des intentions de vote dans le Radar',
    }),
  ).toHaveAttribute('href', '/radar/#series');
});

test('Polradar identifie le média, son logo et son dossier d’origine', async ({
  request,
  page,
}) => {
  await page.goto('/');
  const home = JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()) ?? '{}',
  );
  const publisher = home['@graph'].find(
    (node: { '@type': string }) => node['@type'] === 'NewsMediaOrganization',
  );
  const website = home['@graph'].find(
    (node: { '@type': string }) => node['@type'] === 'WebSite',
  );
  expect(publisher).toMatchObject({
    '@id': 'https://polradar.fr/#publisher',
    name: 'Polradar',
    url: 'https://polradar.fr/',
  });
  expect(website.publisher['@id']).toBe(publisher['@id']);
  const logo = new URL(publisher.logo);
  expect(logo.origin).toBe('https://polradar.fr');
  expect((await request.get(logo.pathname)).ok()).toBe(true);

  await page.goto('/dossiers/villepin-abattement-pensions-retraites/');
  const canonical = page.locator('link[rel="canonical"]');
  await expect(canonical).toHaveCount(1);
  const url = await canonical.getAttribute('href');
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    'content',
    url ?? '',
  );
  await expect(
    page.locator('meta[name="robots"][content*="noindex"]'),
  ).toHaveCount(0);
  const dossier = JSON.parse(
    (await page
      .locator('script[type="application/ld+json"]')
      .first()
      .textContent()) ?? '{}',
  );
  expect(dossier).toMatchObject({
    '@type': 'Article',
    url,
    mainEntityOfPage: { '@id': url },
    publisher,
  });
  const shares = await page
    .locator('a[href^="https://twitter.com/intent/tweet"]')
    .evaluateAll((anchors) =>
      anchors.map((a) =>
        new URL(a.getAttribute('href') ?? '').searchParams.get('url'),
      ),
    );
  expect(shares).toEqual([url]);
});
