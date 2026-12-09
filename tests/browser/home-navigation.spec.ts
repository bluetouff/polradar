import { expect, test } from '@playwright/test';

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
    'Le Radar',
    'Recherche',
    'Comparer',
    'Mon suivi',
  ]);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  const dock = await nav.boundingBox();
  expect(dock).not.toBeNull();
  expect(dock!.height).toBeGreaterThanOrEqual(44);
  expect(dock!.y + dock!.height).toBeCloseTo(800, 0);
  const radar = nav.getByRole('link', { name: 'Le Radar' });
  await radar.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/radar\/$/);
  await expect(radar).toHaveCount(1);
  await expect(radar).toHaveAttribute('aria-current', 'page');
  await page.locator('.masthead .wordmark').press('Enter');
  await expect(page.locator('main h1')).toContainText('Présidentielle');

  const search = nav.getByRole('link', { name: 'Recherche' });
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
    if (width === 390) {
      const radar = page.getByRole('region', { name: 'Le Radar', exact: true });
      await expect(radar.getByRole('link')).toBeInViewport({ ratio: 1 });
      const band = (await radar.boundingBox())!;
      const dock = (await page.locator('.site-navigation').boundingBox())!;
      expect(band.y + band.height).toBeLessThanOrEqual(dock.y);
    }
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
      expect(primary.slice(1, 4)).toEqual([
        '/sondages/',
        '/radar/',
        '/breves/',
      ]);
    }
    const explorer = await hrefs('.site-directory nav a:visible');
    expect(new Set(explorer).size).toBe(explorer.length);
    expect(explorer.filter((link) => primary.includes(link))).toEqual([]);
    expect(explorer.length).toBeLessThanOrEqual(15);
    for (const path of ['/api/', '/mcp/', '/sources/', '/rubriques/'])
      expect(explorer).toContain(path);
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

test('l’accueil donne au Radar toute la hauteur des six accès sur grand écran', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  const page = await context.newPage();
  try {
    await page.goto('/');
    const radar = page.getByRole('region', { name: 'Le Radar', exact: true });
    const radarLink = radar.getByRole('link');
    const choices = page.getByRole('navigation', { name: 'Par où commencer' });
    const links = choices.getByRole('link');
    await expect(links).toHaveCount(6);
    await expect(radarLink).toHaveAttribute(
      'href',
      /^\/radar\/(#paire-[a-z0-9-]+)?$/,
    );

    for (const [width, columns] of [
      [320, 2],
      [390, 2],
      [900, 3],
      [1280, 2],
      [1440, 2],
    ]) {
      await page.setViewportSize({ width, height: 900 });
      const radarBox = (await radarLink.boundingBox())!;
      const choicesBox = (await choices.boundingBox())!;
      const cards = await links.evaluateAll((elements) =>
        elements.map((element) => {
          const box = element.getBoundingClientRect();
          return { x: box.x, y: box.y, width: box.width };
        }),
      );
      expect(new Set(cards.map(({ x }) => x)).size).toBe(columns);
      expect(new Set(cards.map(({ y }) => y)).size).toBe(6 / columns);
      if (width >= 1280) {
        expect(radarBox.x).toBeGreaterThan(choicesBox.x + choicesBox.width);
        expect(radarBox.y).toBeCloseTo(choicesBox.y, 0);
        expect(radarBox.height).toBeCloseTo(choicesBox.height, 0);
        expect(radarBox.width).toBeGreaterThan(cards[0].width);
        await expect(
          radar.getByText('Deux listes de candidats, une même enquête'),
        ).toBeVisible();
      } else {
        expect(radarBox.y + radarBox.height).toBeLessThan(choicesBox.y);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }

    await radarLink.focus();
    await expect(radarLink).toBeFocused();
    for (const link of await links.all()) {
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
