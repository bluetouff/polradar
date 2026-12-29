import { expect, test } from '@playwright/test';

test('l’édition et les trois outils tiennent dans le premier écran', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const links = page.locator('.home-edition').getByRole('link');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    for (const width of [360, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 761 ? 720 : 900 });
      await page.goto('/');
      await expect(links).toHaveCount(4);
      for (const link of await links.all()) {
        await expect(link).toBeInViewport({ ratio: 1 });
      }
      await expect(page.locator('.cover-story h2')).toBeInViewport();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
  }
  await links.first().focus();
  for (const link of await links.all()) {
    await expect(link).toBeFocused();
    expect(
      await link.evaluate((a) => getComputedStyle(a).outlineStyle),
    ).not.toBe('none');
    await page.keyboard.press('Tab');
  }
  expect(errors).toEqual([]);
});

test('l’accueil donne accès aux preuves et aux trois outils sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 360, height: 720 },
  });
  try {
    await page.goto('/');
    const radar = page.locator('.home-edition-radar');
    const href = await radar.getAttribute('href');
    await expect(radar.locator('time').first()).toHaveAttribute(
      'datetime',
      /^\d{4}-\d{2}-\d{2}$/,
    );
    await radar.press('Enter');
    await expect(page).toHaveURL(href!);
    if (href?.includes('#')) {
      const pair = page.locator('#' + href.split('#')[1]);
      await expect(pair).toBeVisible();
      await expect(
        pair.getByRole('link', { name: /résultats, p\./i }).first(),
      ).toHaveAttribute('href', /^https:/);
    }
    for (const [label, url] of [
      ['Comparer les programmes', '/comparer/'],
      ['Vérifier une affirmation', '/radar/verifier/'],
      ['Voir les sondages', '/sondages/'],
    ]) {
      await page.goto('/');
      await page
        .getByRole('navigation', { name: 'Outils de la présidentielle' })
        .getByRole('link', { name: label })
        .press('Enter');
      await expect(page).toHaveURL(url);
      await expect(page.locator('main h1')).toBeVisible();
    }
  } finally {
    await page.close();
  }
});

test('la date et les outils de la Une restent en place lors du chargement de la police', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let releaseFont!: () => void;
  const fontReady = new Promise<void>((resolve) => {
    releaseFont = resolve;
  });
  await page.route('**/newsreader-latin.*.woff2', async (route) => {
    await fontReady;
    await route.continue();
  });
  const tools = page.locator('.home-edition-tools');
  let top: number;
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.load('600 1rem Archivo'));
    top = (await tools.boundingBox())!.y;
  } finally {
    releaseFont();
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => resolve()),
    );
  });
  expect(Math.abs((await tools.boundingBox())!.y - top)).toBeLessThan(2);
});

test('l’illustration du calendrier se charge quand le visiteur l’ouvre', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calendarImages: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/palais-elysee.')) {
      calendarImages.push(request.url());
    }
  });
  await page.goto('/');
  const art = page.locator('.cover-art');
  await art
    .locator('.feature-drawing')
    .evaluate((image: HTMLImageElement) => image.decode());
  expect(calendarImages).toHaveLength(0);
  const height = (await art.boundingBox())!.height;
  await page
    .getByRole('button', { name: 'Le calendrier de la présidentielle' })
    .press('Enter');
  const palace = art.locator('.cover-illustration img');
  await palace.evaluate((image: HTMLImageElement) => image.decode());
  await expect(palace).toBeVisible();
  expect(calendarImages).toHaveLength(1);
  expect(Math.abs((await art.boundingBox())!.height - height)).toBeLessThan(1);
});

test('la recherche conserve la saisie si le stockage de session est bloqué', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Stockage bloqué', 'SecurityError');
      },
    });
  });
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const question = 'Que proposent les candidats sur la suppression de la CSG ?';
  await page.goto('/');
  const cover = page.getByRole('searchbox', {
    name: 'Que voulez-vous comprendre ?',
  });
  await cover.fill(question);
  await cover.press('Enter');
  await expect(page).toHaveURL(/\/recherche\/$/);
  await expect(page.getByRole('searchbox')).toHaveValue(question);
  await expect(page.locator('#search-results')).toContainText('CSG');
  expect(
    requests.some((url) => new URL(url).pathname === '/api/v1/reponse'),
  ).toBe(false);
  expect(requests.every((url) => !new URL(url).searchParams.has('q'))).toBe(
    true,
  );
});

test('sans JavaScript, l’accueil mène au catalogue lisible', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/', baseURL).href);
    await expect(page.locator('#cover-query')).toBeHidden();
    await page.getByRole('link', { name: 'Parcourir le catalogue' }).click();
    await expect(
      page.getByRole('heading', { name: 'Catalogue sans JavaScript' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('les accès mobiles restent disponibles après défilement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('link')).toHaveText([
    'Recherche',
    'Comparer',
    'Sondages',
    'Mon suivi',
  ]);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const dock = await nav.boundingBox();
  expect(dock).not.toBeNull();
  expect(dock!.height).toBeGreaterThanOrEqual(44);
  expect(dock!.y + dock!.height).toBeCloseTo(800, 0);
  await nav.getByRole('link', { name: 'Recherche' }).press('Enter');
  await expect(page).toHaveURL('/recherche/');
  const directory = page.locator('.site-directory');
  await directory.locator('summary').press('Enter');
  const radar = directory.getByRole('link', { name: 'Le Radar' });
  await expect(radar).toHaveCount(1);
  await radar.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/radar\/$/);
  await directory.locator('summary').press('Enter');
  await expect(radar).toHaveCount(1);
  await expect(radar).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Escape');
  await page.locator('.masthead .wordmark').press('Enter');
  await expect(page.locator('main h1')).toContainText('Présidentielle');

  const search = page.locator('.masthead-search');
  await expect(search).toBeVisible();
  await search.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/recherche\/$/);
  await expect(nav.getByRole('link', { name: 'Recherche' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('le nucléaire et la vérification des chiffres s’ouvrent depuis l’accueil', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 820 });
  await page.goto('/');
  const topics = page.getByRole('navigation', { name: 'Recherches suggérées' });
  await topics.getByRole('link', { name: 'Nucléaire' }).click();
  await expect(page.locator('#compare-question')).toHaveValue(
    'climat-production-nucleaire',
  );
  await expect(page.locator('#compare-candidate-0')).toHaveValue('');
  await expect(page.locator('#compare-candidate-1')).toHaveValue('');
  await page.goBack();
  const choices = page.getByRole('navigation', { name: 'Par où commencer' });
  await expect(choices.getByRole('link')).toHaveCount(6);
  await page.locator('.site-directory summary').click();
  await page
    .getByRole('navigation', { name: 'Rubriques et outils' })
    .getByRole('link', { name: 'Déclarations et chiffres publics' })
    .click();
  await expect(page).toHaveURL(/\/economie\/declarations\/$/);
  await expect(page.locator('main h1')).toBeVisible();
});

test('le calendrier reste lisible avec des caractères agrandis sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/');
  await page.evaluate(async () => {
    document.documentElement.style.setProperty(
      'font-size',
      '200%',
      'important',
    );
    await document.fonts.ready;
  });
  const calendar = page.locator('.cover-calendar');
  const overflow = await calendar
    .locator('a, dt, dd')
    .evaluateAll((items) =>
      items.some((item) => item.scrollWidth > item.clientWidth + 1),
    );
  expect(overflow).toBe(false);
  await expect(calendar.locator('time[datetime]')).toHaveCount(2);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await expect(
    calendar.getByRole('link', { name: 'Calendrier électoral' }),
  ).toHaveAttribute('href', '/reperes/');
});

test('les sujets et les outils professionnels restent accessibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(new URL('/', baseURL).href);
    const topics = page.getByRole('navigation', {
      name: 'Recherches suggérées',
    });
    await topics.getByRole('link', { name: 'Retraites' }).click();
    await expect(page).toHaveURL(/\/themes\/retraites\/$/);
    const disclosure = page.locator('.site-directory summary');
    await disclosure.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('navigation', { name: 'Rubriques et outils' });
    await expect(
      panel.getByRole('link', { name: 'Toutes les questions', exact: true }),
    ).toBeVisible();
    await panel
      .getByRole('link', { name: 'Données et outils professionnels' })
      .click();
    await expect(page).toHaveURL(/\/rubriques\/#professionnels$/);
    await expect(
      page
        .locator('#professionnels')
        .getByRole('link', { name: 'API publique' }),
    ).toHaveAttribute('href', '/api/');
  } finally {
    await context.close();
  }
});

test('Explorer indique la page actuelle sans JavaScript à 320 × 568', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    await page.goto('/economie/simulateurs/');
    const disclosure = page.locator('.site-directory summary');
    await disclosure.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('navigation', { name: 'Rubriques et outils' });
    const current = panel.getByRole('link', {
      name: 'Mon quotidien',
      exact: true,
    });
    await expect(current).toBeVisible();
    await expect(current).toHaveAttribute('aria-current', 'page');
    await disclosure.focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeHidden();
  } finally {
    await page.close();
  }
});

test('Ma commune est accessible depuis les pages intérieures au clavier et sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    for (const width of [320, 768, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/economie/');
      const mobile = width === 320;
      const explorer = page.locator('.site-directory summary');
      const navigation = page.getByRole('navigation', {
        name: mobile ? 'Rubriques et outils' : 'Navigation principale',
      });
      if (mobile) await explorer.press('Enter');
      const commune = navigation.getByRole('link', {
        name: 'Ma commune',
        exact: true,
      });
      await expect(commune).toHaveAttribute('href', '/territoires/');
      await expect(commune).toBeVisible();
      await commune.press('Enter');
      await expect(page).toHaveURL('/territoires/');
      if (mobile) await explorer.press('Enter');
      await expect(commune).toHaveAttribute('aria-current', 'page');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  } finally {
    await page.close();
  }
});

test('Explorer complète les liens principaux et donne accès à l’annuaire', async ({
  page,
}) => {
  for (const [width, height] of [
    [320, 568],
    [360, 740],
    [390, 844],
    [768, 720],
    [1280, 720],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const summary = page.locator('.site-directory summary');
    const panel = page.getByRole('navigation', { name: 'Rubriques et outils' });
    await expect(panel).toBeHidden();
    await summary.focus();
    await page.keyboard.press('Enter');
    const hrefs = (selector: string) =>
      page
        .locator(selector)
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    const primary = await hrefs('.site-navigation a:visible');
    if (width > 760) {
      expect(primary).toEqual([
        '/',
        '/candidats/',
        '/comparer/',
        '/sondages/',
        '/radar/',
        '/economie/',
        '/votes/',
        '/territoires/',
        'https://l0g.fr/soutenir/',
      ]);
      await expect(page.locator('.home-brief-more')).toHaveAttribute(
        'href',
        '/breves/',
      );
    }
    const explorer = await hrefs('.site-directory nav a:visible');
    expect(new Set(explorer).size).toBe(explorer.length);
    expect(explorer.filter((link) => primary.includes(link))).toEqual([]);
    expect(explorer.length).toBeLessThanOrEqual(width <= 760 ? 16 : 15);
    if (width <= 760) expect(explorer).toContain('/economie/');
    for (const path of ['/api/', '/mcp/', '/sources/'])
      expect(explorer).toContain(path);
    expect([...primary, ...explorer]).toContain('/rubriques/');
    const bounds = (await panel.boundingBox())!;
    const dock =
      width <= 760
        ? (await page.locator('.site-navigation').boundingBox())!
        : null;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(dock?.y ?? height);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('link').first()).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(summary).toBeFocused();
    await expect(panel).toBeHidden();
    await summary.press('Enter');
    await panel.getByRole('link').last().focus();
    await page.keyboard.press('Tab');
    await expect(panel).toBeHidden();
  }
  await page.goto('/');
  const footer = await page
    .locator('.footer-columns a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  await page.locator('.site-directory summary').click();
  await page
    .getByRole('navigation', { name: 'Rubriques et outils' })
    .getByRole('link', { name: 'Toutes les rubriques' })
    .click();
  await expect(page).toHaveURL(/\/rubriques\/$/);
  const catalogue = await page
    .locator('.rubrique-index a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(footer.filter((link) => !catalogue.includes(link))).toEqual([]);
  for (const path of [
    '/studio/',
    '/api/',
    '/mcp/',
    '/financements/',
    '/sondages/notices/',
    '/votes/recherche/',
    '/economie/simulateurs/#outils-de-calcul',
  ])
    expect(catalogue).toContain(path);
});

test('le dessin de la une, la carte Numérique et le fil précèdent les six accès', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const illustration = page.locator('.election-cover img.feature-drawing');
    const news = page.getByRole('region', { name: 'Brèves de campagne' });
    const radar = page.getByRole('region', { name: 'Le Radar', exact: true });
    const radarLink = radar.getByRole('link');
    const choices = page.getByRole('navigation', { name: 'Par où commencer' });
    const links = choices.getByRole('link');
    await expect(links).toHaveCount(6);
    await expect(radarLink).toHaveAttribute(
      'href',
      /^\/radar\/(#paire-[a-z0-9-]+)?$/,
    );
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(illustration).toBeVisible();
      await expect
        .poll(() =>
          illustration.evaluate((image: HTMLImageElement) => image.currentSrc),
        )
        .toBe(
          await news
            .locator('.home-brief-lead img')
            .evaluate((image: HTMLImageElement) => image.src),
        );
      await expect
        .poll(() =>
          illustration.evaluate(
            (image: HTMLImageElement) => image.naturalWidth,
          ),
        )
        .toBeGreaterThan(0);
      const art = (await page
        .locator('.election-cover .cover-art')
        .boundingBox())!;
      const digital = (await page.locator('.home-digital').boundingBox())!;
      const articles = (await news.boundingBox())!;
      const tools = (await choices.boundingBox())!;
      if (width > 760) {
        expect(art.x + art.width).toBeLessThan(articles.x);
        expect(Math.abs(art.y - digital.y)).toBeLessThan(3);
      } else {
        expect(art.y + art.height).toBeLessThanOrEqual(digital.y);
      }
      expect(digital.y + digital.height).toBeLessThanOrEqual(articles.y);
      await expect(news.locator('article img')).toHaveCount(3);
      await expect(illustration).toHaveAttribute('fetchpriority', 'high');
      await expect(page.locator('img[fetchpriority=high]')).toHaveCount(1);
      expect(articles.y + articles.height).toBeLessThanOrEqual(tools.y);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }

    await links.first().focus();
    await expect(links.first()).toBeFocused();
    for (const link of (await links.all()).slice(1)) {
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
    }
  } finally {
    await context.close();
  }
});

test('l’accueil ouvre les candidatures, une question, le comparateur et le dernier scénario', async ({
  page,
}) => {
  for (const [width, height] of [
    [390, 844],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const choices = page.getByRole('navigation', { name: 'Par où commencer' });
    await choices.getByRole('link', { name: /candidatures/ }).click();
    const candidate = page
      .locator('main a[href^="/candidats/"]')
      .filter({
        hasText: 'Gabriel Attal',
      })
      .first();
    await candidate.click();
    await expect(page.locator('main h1')).toContainText('Gabriel Attal');

    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Recherches suggérées' })
      .getByRole('link', { name: 'Toutes les questions' })
      .click();
    const firstQuestion = page
      .locator('main a[href^="/questions/"]:visible')
      .first();
    await firstQuestion.click();
    await expect(page).toHaveURL(/\/questions\/[^/]+\/$/);
    await expect(page.locator('main h1')).toBeVisible();

    await page.goto('/');
    await choices
      .getByRole('link', { name: /Comparer les programmes/ })
      .click();
    await expect(page).toHaveURL(/\/comparer\/$/);
    await expect(page.locator('#compare-question')).toBeVisible();

    await page.goto('/');
    const latest = page.getByRole('link', {
      name: 'Dernier terrain documenté',
    });
    const fieldworkEnd = await latest.locator('+ span time').textContent();
    await latest.click();
    await expect(page).toHaveURL(/\/sondages\/#enquete=/);
    await expect(page.locator('#poll-bar-date')).toContainText(
      fieldworkEnd!.trim(),
    );

    await page.goto('/');
    await page.locator('.site-directory summary').click();
    await page
      .getByRole('navigation', { name: 'Rubriques et outils' })
      .getByRole('link', { name: 'Serveur MCP' })
      .click();
    await expect(page).toHaveURL(/\/mcp\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('MCP');
  }
});

test('une demande de réponse sans stockage attend une confirmation explicite', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Stockage bloqué', 'SecurityError');
      },
    });
  });
  const question = 'Que proposent les candidats sur le logement social ?';
  const posts: unknown[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    posts.push(route.request().postDataJSON());
    await route.fulfill({
      json: { donnees: { etat: 'sans-resultat', resultats: [] } },
    });
  });
  await page.goto('/');
  await page.getByRole('searchbox').fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const confirm = page.getByRole('button', {
    name: 'Obtenir une réponse sourcée',
  });
  await expect(page.getByRole('searchbox')).toHaveValue(question);
  await expect(page.locator('#search-handoff-status')).toBeVisible();
  await expect(confirm).toBeFocused();
  await expect(page).toHaveURL(/\/recherche\/$/);
  expect(posts).toHaveLength(0);
  await page.keyboard.press('Enter');
  await expect.poll(() => posts).toEqual([{ question }]);
  await expect(page.locator('#search-handoff-status')).toBeHidden();
});

test('la fiche ouvre le comparateur sur la bonne question et la bonne candidature', async ({
  page,
}) => {
  await page.goto('/mesures/lisnard-baisser-csg-revenus-activite-66/');
  await page.getByRole('link', { name: 'Comparer sur cette question' }).click();
  await expect(page.locator('#compare-question')).toHaveValue(
    'fiscalite-csg-salaires',
  );
  await expect(page.locator('#compare-candidate-0')).toHaveValue('lisnard');
});

test('le choix de langue reste dans l’en-tête et mène à la page équivalente sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    const record = 'lisnard-soutenir-ukraine-livraisons-materiel';
    for (const [width, frenchPath, englishPath] of [
      [320, '/', '/en/'],
      [1440, '/mesures/' + record + '/', '/en/records/' + record + '/'],
    ] as const) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(frenchPath);
      const french = page.getByRole('navigation', { name: 'Langue du site' });
      await expect(french.locator('[aria-current="true"]')).toHaveText('FR');
      const toEnglish = french.getByRole('link', { name: 'English' });
      await expect(toEnglish).toHaveAttribute('href', englishPath);
      await expect(toEnglish).toHaveAttribute('hreflang', 'en');
      await expect(toEnglish).toBeInViewport({ ratio: 1 });
      const target = await toEnglish.boundingBox();
      expect(target?.width).toBeGreaterThanOrEqual(44);
      expect(target?.height).toBeGreaterThanOrEqual(44);
      await toEnglish.press('Enter');
      await expect(page).toHaveURL(englishPath);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');

      const english = page.getByRole('navigation', { name: 'Site language' });
      await expect(english.locator('[aria-current="true"]')).toHaveText('EN');
      const toFrench = english.getByRole('link', { name: 'Français' });
      await expect(toFrench).toHaveAttribute('href', frenchPath);
      await expect(toFrench).toBeInViewport({ ratio: 1 });
      await toFrench.press('Enter');
      await expect(page).toHaveURL(frenchPath);
    }
    await page.goto('/questions-suivies/');
    await expect(
      page
        .getByRole('navigation', { name: 'Langue du site' })
        .getByRole('link', { name: 'English' }),
    ).toHaveAttribute('href', '/en/');
    await expect(page.locator('head link[hreflang="en"]')).toHaveCount(0);
  } finally {
    await page.close();
  }
});

test('le logo reste centré entre les commandes quand le texte double', async ({
  page,
}) => {
  for (const path of ['/', '/en/', '/presse/', '/en/press/']) {
    await page.goto(path);
    await page.evaluate(async () => {
      document.documentElement.style.setProperty(
        'font-size',
        '200%',
        'important',
      );
      await document.fonts.ready;
    });
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      const mark = (await page.locator('.masthead .wordmark').boundingBox())!;
      expect(Math.abs(mark.x + mark.width / 2 - width / 2)).toBeLessThan(2);
      for (const button of await page
        .locator('.masthead-actions a:visible')
        .all()) {
        expect((await button.boundingBox())!.x).toBeGreaterThanOrEqual(
          mark.x + mark.width,
        );
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});

test('le thème s’applique avant les modules partagés et reste cohérent après leur chargement', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.addInitScript(() =>
    localStorage.setItem('polradar.appearance.v1', 'dark'),
  );
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/_astro/*.js', async (route) => {
    await ready;
    await route.continue();
  });
  const button = page.locator('.appearance-toggle');
  try {
    await page.goto('/en/documents/', { waitUntil: 'commit' });
    await expect(button).toBeVisible();
    await expect(button).toBeDisabled();
    await expect(page.locator('html')).toHaveAttribute(
      'data-appearance',
      'dark',
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      '#303238',
    );
    await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
      'content',
      'dark',
    );
  } finally {
    release();
  }
  await expect(button).toBeEnabled();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.press('Enter');
  await expect(page.locator('html')).toHaveAttribute(
    'data-appearance',
    'light',
  );
});

test('Carbone suit le système puis conserve le choix au clavier entre les pages', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Mode sombre Carbone' });
  const paper = page.locator('.page-column');
  const drawing = page.locator('.election-cover img.feature-drawing');
  const cover = page.locator('.election-cover');
  const expectTransparentCover = async () => {
    for (const part of [
      drawing,
      cover.locator('.cover-art'),
      cover.locator('.cover-copy'),
    ]) {
      await expect(part).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    }
  };
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(drawing).toHaveCSS('filter', /invert\(1\)/);
  await expectTransparentCover();
  await expect(page.locator('.masthead .brand-signature')).toHaveCSS(
    'content',
    /polradar-carbone\.svg/,
  );
  await expect(paper).toHaveCSS('background-color', 'rgb(48, 50, 56)');
  await expect(page.locator('.publication-header')).toHaveCSS(
    'background-color',
    'rgb(58, 60, 67)',
  );
  await expect(page.locator('.home-digital')).toHaveCSS(
    'background-color',
    'rgb(58, 60, 67)',
  );
  await expect(page.locator('.publication-footer')).toHaveCSS(
    'background-color',
    'rgb(58, 60, 67)',
  );
  await expect(page.locator('.cover-default h1 > span')).toHaveCSS(
    'color',
    'rgb(255, 163, 164)',
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    'content',
    '#303238',
  );
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expectTransparentCover();
  await toggle.press('Space');
  await expect(toggle).toBeFocused();
  await expect(toggle).not.toHaveCSS('outline-style', 'none');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/en/');
  const english = page.getByRole('button', { name: 'Carbon dark mode' });
  await expect(english).toHaveAttribute('aria-pressed', 'true');
  await expect(paper).toHaveCSS('background-color', 'rgb(48, 50, 56)');
  await english.press('Enter');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/radar/');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(paper).toHaveCSS('background-color', 'rgb(247, 245, 238)');
});

test('Carbone reste accessible avec le stockage bloqué et sur petit écran', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Stockage bloqué', 'SecurityError');
      },
    });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  for (const path of ['/', '/en/', '/sondages/']) {
    await page.goto(path);
    const toggle = page.locator('.appearance-toggle');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => document.fonts.ready);
      const box = (await toggle.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      for (const item of await page
        .locator('.masthead :is(a,summary):visible')
        .all()) {
        const other = (await item.boundingBox())!;
        expect(
          other.x + other.width <= box.x + 1 ||
            other.x >= box.x + box.width - 1 ||
            other.y + other.height <= box.y ||
            other.y >= box.y + box.height,
        ).toBeTruthy();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.appearance-toggle')).toBeHidden();
  await expect(page.locator('html')).toHaveCSS(
    'color-scheme',
    /^(light only|only light)$/,
  );
});

test('sans JavaScript, la Une reste lisible et ne propose pas un bouton inactif', async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    colorScheme: 'dark',
  });
  try {
    await page.goto('/');
    await expect(page.locator('.appearance-toggle')).toBeHidden();
    await expect(page.locator('.page-column')).toHaveCSS(
      'background-color',
      'rgb(247, 245, 238)',
    );
  } finally {
    await page.close();
  }
});

test('la Une conserve le fond éditorial, ses pictogrammes et les liens vers les données', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  for (const path of ['/', '/en/']) {
    await page.goto(path);
    for (const link of ['.masthead .wordmark', '.footer-brand']) {
      const signature = page.locator(link + ' img.brand-signature');
      await expect(signature).toHaveAttribute('src', '/marque/polradar.svg');
      await expect(signature).toHaveJSProperty('naturalWidth', 252);
      await expect(signature).toHaveJSProperty('naturalHeight', 48);
    }
    for (const width of [320, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator('.page-column')).toHaveCSS(
        'background-color',
        'rgb(247, 245, 238)',
      );
      await expect(page.locator('.directory-trigger-icon .icon')).toHaveCSS(
        'mask-image',
        /pictos-menu/,
      );
      const brand = await page.locator('.masthead .wordmark').boundingBox();
      expect(Math.abs(brand!.x + brand!.width / 2 - width / 2)).toBeLessThan(2);
      await expect(page.locator('.pledges a')).toHaveCount(2);
      await expect(page.locator('.focus-poll a')).toHaveAttribute(
        'href',
        /\.pdf#page=17$/,
      );
      await expect(page.locator('.focus-poll')).toContainText('OpinionWay');
      await expect(page.locator('.focus-poll')).toContainText('944');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  }
});
