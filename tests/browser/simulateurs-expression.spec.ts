import { expect, test } from '@playwright/test';

test('Mon quotidien ouvre les questions documentées avant les outils de calcul', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/economie/simulateurs/');
  const questions = page.locator('[data-everyday-question]');
  await expect(questions.first()).toBeVisible();
  for (const id of [
    'social-prix-alimentation',
    'social-allocations-familiales',
    'climat-tarifs-transports-quotidiens',
    'climat-prix-electricite-menages',
    'climat-prix-carburants-pompe',
  ])
    await expect(page.locator(`[data-everyday-question="${id}"]`)).toHaveCount(
      1,
    );

  const firstQuestionBeforeCalculators = await questions
    .first()
    .evaluate((el) =>
      Boolean(
        el.compareDocumentPosition(
          document.getElementById('outils-de-calcul')!,
        ) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    );
  expect(firstQuestionBeforeCalculators).toBe(true);
  for (const card of await questions.all()) {
    const people = await card
      .locator('.everyday-question-coverage strong')
      .textContent();
    expect(Number(people)).toBeGreaterThanOrEqual(6);
    await expect(card.getByRole('link', { name: /^Comparer/ })).toHaveCount(1);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('la question du coût de l’alimentation ouvre directement trois candidatures documentées', async ({
  page,
}) => {
  await page.goto('/economie/simulateurs/');
  const questionId = 'social-prix-alimentation';
  const question = page.locator(`[data-everyday-question="${questionId}"]`);
  const link = question.getByRole('link', { name: /^Comparer/ });
  const href = await link.getAttribute('href');
  expect(href).toMatch(/^\/comparer\/#comparaison\?/);
  const preset = new URLSearchParams(href!.split('?')[1]).get('c')!.split(',');
  expect(preset).toHaveLength(3);

  await link.click();
  const title = page.locator('#comparison-theme-title');
  await expect(title).toBeFocused();
  await expect(title).toContainText('prix des courses');
  await expect(page.locator('#compare-question')).toHaveValue(questionId);
  await expect(page.locator('.comparison-card')).toHaveCount(3);
  for (const candidate of preset) {
    const card = page.locator(`#comparaison-${candidate}`);
    await expect(card).toBeVisible();
    expect(await card.locator('a[href^="/mesures/"]').count()).toBeGreaterThan(
      0,
    );
  }
  await expect(page.locator('select#compare-candidate-0')).toBeEnabled();
});

test('une question quotidienne mène aux réponses et aux sources sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/economie/simulateurs/');
    const question = page.locator(
      '[data-everyday-question="social-allocations-familiales"]',
    );
    await question
      .getByRole('link', { name: /^Lire les réponses et leurs sources/ })
      .click();
    await expect(page).toHaveURL(
      /\/questions\/social-allocations-familiales\/$/,
    );
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Qui toucherait les allocations familiales/,
      }),
    ).toBeVisible();
    expect(await page.locator('a[href^="/mesures/"]').count()).toBeGreaterThan(
      6,
    );
  } finally {
    await context.close();
  }
});

test('les quatorze outils sont accessibles depuis Mon quotidien sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/economie/simulateurs/');
  await expect(
    page.getByRole('heading', { name: 'Mon quotidien' }),
  ).toBeVisible();
  const tools = page.locator('[data-simulator-card]');
  await expect(tools).toHaveCount(14);
  const coverage = tools.locator('.daily-tool-coverage');
  await expect(coverage).toHaveCount(14);
  await expect(coverage.first()).toContainText('candidatures documentées');
  await expect(tools.locator('meter')).toHaveCount(14);
  const destinations = await tools.evaluateAll((links) =>
    links.map((link) => link.getAttribute('href')),
  );
  expect(new Set(destinations).size).toBe(14);
  const category = page
    .getByRole('navigation', { name: 'Catégories des simulateurs' })
    .getByRole('link', { name: 'Préparer ma retraite ou une succession' });
  await category.press('Enter');
  await expect(page).toHaveURL(/#daily-avenir$/);
  await expect(page.locator('#daily-avenir')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-simulator-card="retraite"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.locator('[data-simulator-card="successions"]'),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/economie\/simulateurs\/successions\/$/);
  await expect(
    page.getByRole('heading', { name: 'Droits de succession', level: 1 }),
  ).toBeVisible();
  const share = page.getByRole('textbox', { name: /Part nette reçue/ });
  await expect(share).toBeVisible();
  await expect(page.locator('[data-simulator-amount]').first()).toHaveText(
    /8\s*194,35/,
  );
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET') writes.push(request.method());
  });
  await share.fill('-1');
  await share.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(share).toHaveAttribute('aria-invalid', 'true');
  await expect(share).toBeFocused();
  await expect(page.locator('[data-simulator-results]')).toBeHidden();
  await share.fill('100 000');
  await share.press('Enter');
  await expect(page.locator('[data-simulator-amount]').first()).toHaveText(
    /^0\s*€/,
  );
  await expect(page.getByText('Non chiffrable', { exact: true })).toBeVisible();
  expect(writes).toEqual([]);
  await expect(page).toHaveURL(/\/successions\/$/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('un calcul et ses sources restent lisibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/economie/simulateurs/carburants/');
    await expect(page.locator('[data-household]')).toBeHidden();
    const rows = page.locator('[data-simulator-row]');
    await expect(rows).toHaveCount(7);
    await expect(
      rows
        .filter({ has: page.getByRole('heading', { name: 'Fabien Roussel' }) })
        .locator('[data-simulator-amount]'),
    ).toHaveText(/^\s*64\s*€\s*$/);
    await expect(
      rows
        .filter({
          has: page.getByRole('heading', { name: 'Jean-Luc Mélenchon' }),
        })
        .locator('[data-simulator-amount]'),
    ).toHaveText(/^\s*68\s*€\s*$/);
    await expect(page.locator('[data-simulator-amount]').first()).toHaveText(
      /78,06/,
    );
    await expect(
      page.getByText('Amendement rejeté le 2 novembre 2026'),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /DGEC.*20 novembre 2026/ }),
    ).toHaveAttribute(
      'href',
      'https://www.ecologie.gouv.fr/sites/default/files/documents/Prix%20HTT%20et%20TTC%20depuis%20janvier%202020_0.xlsx',
    );
    const registry = page.locator('[data-simulator-proposals]');
    await expect(registry.locator('[data-proposal-filter]')).toBeHidden();
    await expect(
      registry.locator('a[href="/mesures/zemmour-taxes-carburants/"]'),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('la crèche et le premier achat relient les calculs aux barèmes et aux engagements', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/economie/simulateurs/');
  await page.getByRole('link', { name: /Coût de la crèche publique/ }).click();
  const amounts = page.locator('[data-simulator-amount]');
  await expect(amounts.first()).toHaveText(/297,60/);
  await expect(
    page.getByRole('link', { name: /barème des participations/ }),
  ).toHaveAttribute('href', /^https:\/\/www\.caf\.fr\//);
  const resources = page.getByRole('textbox', {
    name: /Ressources mensuelles/,
  });
  await resources.fill('0');
  await resources.press('Enter');
  await expect(amounts.first()).toHaveText(/^80\s*€/);
  await expect(
    page
      .locator('[data-simulator-results]')
      .getByRole('link', { name: 'Fiche et source' }),
  ).toHaveAttribute('href', '/mesures/melenchon-creches-publiques-gratuites/');

  await page
    .getByRole('link', { name: 'Mon quotidien', exact: true })
    .first()
    .click();
  await page.getByRole('link', { name: /Premier achat immobilier/ }).click();
  const price = page.getByRole('textbox', { name: /Prix imposable/ });
  await price.fill('100 000');
  await price.press('Enter');
  await expect(amounts.first()).toHaveText(/5\s*806,65/);
  await expect(amounts.last()).toHaveText(/^0\s*€/);
  await expect(
    page.getByRole('link', { name: /trouver le taux du département/ }),
  ).toHaveAttribute(
    'href',
    'https://www.impots.gouv.fr/droits-denregistrement',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test('le temps de travail distingue les durées générales et les propositions ciblées', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/economie/simulateurs/temps-de-travail/');
  const weeks = page.getByRole('textbox', { name: 'Semaines travaillées' });
  await weeks.fill('2');
  await weeks.press('Enter');
  const calculated = page.locator('[data-simulator-results]');
  await expect(
    calculated.locator('[data-simulator-amount]').first(),
  ).toHaveText('70 h');
  await expect(
    calculated.getByRole('heading', { name: 'Gilles Platret' }),
  ).toBeVisible();
  await expect(calculated.getByText('32 heures')).toHaveCount(0);

  await page.getByRole('link', { name: /^Lire les \d+ propositions/ }).click();
  await expect(page).toHaveURL(/#propositions-associees$/);
  const positions = page.getByRole('region', {
    name: 'Propositions des candidats et des partis',
  });
  await expect(
    positions.getByRole('heading', { name: 'Jean-Luc Mélenchon' }),
  ).toBeVisible();
  await expect(
    positions.getByText(
      /35 heures comme durée légale générale, 32 heures pour les métiers pénibles ou de nuit/,
    ),
  ).toBeVisible();
  await expect(
    positions.getByRole('heading', { name: 'Édouard Philippe' }),
  ).toBeVisible();
  await expect(
    positions.getByRole('heading', { name: 'Parti socialiste' }),
  ).toBeVisible();
  await expect(
    positions.getByRole('link', {
      name: /semaine en quatre jours à nombre d’heures mensuelles constant/,
    }),
  ).toHaveAttribute(
    'href',
    '/mesures/attal-semaine-quatre-jours-heures-mensuelles/',
  );
});

test('le registre se filtre par attribution et reste utilisable au clavier sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto(
    '/economie/simulateurs/temps-de-travail/#propositions-associees',
  );
  const registry = page.locator('[data-simulator-proposals]');
  const filter = registry.getByLabel('Filtrer par attribution');
  const allPositions = registry.locator('[data-simulator-position]');
  const groups = registry.locator('[data-proposal-group]');
  const count = registry.locator('[data-proposal-count]');
  const total = await allPositions.count();
  await expect(count).toHaveText(`${total} propositions`);
  const firstLink = registry.getByRole('link').first();
  await filter.focus();
  await page.keyboard.press('Tab');
  await expect(firstLink).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(filter).toBeFocused();

  await filter.selectOption({ label: 'Gilles Platret' });
  const visible = registry.locator('[data-proposal-group]:visible');
  await expect(visible).toHaveCount(1);
  await expect(
    visible.getByRole('heading', { name: 'Gilles Platret' }),
  ).toBeVisible();
  const proposal = visible.locator('[data-simulator-position]').filter({
    has: page.locator('a[href="/mesures/platret-retour-39-heures/"]'),
  });
  await expect(
    proposal.getByText('Dans les résultats', { exact: true }),
  ).toBeVisible();
  const filtered = await visible.locator('[data-simulator-position]').count();
  await expect(count).toHaveText(
    filtered === 1 ? '1 proposition' : `${filtered} propositions`,
  );
  await expect(allPositions).toHaveCount(total);
  await filter.selectOption('');
  await expect(visible).toHaveCount(await groups.count());
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('les outils CSG, électricité et retraite ouvrent leurs propositions depuis Mon quotidien', async ({
  page,
}) => {
  const tools = [
    {
      id: 'csg',
      href: '/economie/scenarios/csg/#propositions-csg',
      url: /\/economie\/scenarios\/csg\/#propositions-csg$/,
      measure: 'attal-csg-salaires',
    },
    {
      id: 'electricite',
      href: '#prix-electricite-propositions',
      url: /\/economie\/simulateurs\/electricite\/#prix-electricite-propositions$/,
      measure: 'lepen-renegocier-prix-electricite-europe',
    },
    {
      id: 'retraite',
      href: '/comparer/retraites/#autres-propositions-retraites',
      url: /\/comparer\/retraites\/#autres-propositions-retraites$/,
      measure: 'lisnard-age-legal-65-ans-43-ans-et-demi-cotisation',
    },
  ];
  for (const { id, href, url, measure } of tools) {
    await test.step(id, async () => {
      await page.goto('/economie/simulateurs/');
      await page.locator(`[data-simulator-card="${id}"]`).click();
      await page
        .getByRole('link', { name: /^Lire les \d+ propositions/ })
        .and(page.locator(`[href="${href}"]`))
        .click();
      await expect(page).toHaveURL(url);
      const registry = page.locator('[data-simulator-proposals]');
      if (id === 'retraite') {
        await registry
          .locator('summary')
          .filter({ hasText: 'David Lisnard' })
          .click();
      }
      await expect(
        registry.locator(`a[href="/mesures/${measure}/"]`),
      ).toBeVisible();
      if (id === 'csg') {
        const proposal = registry.locator('[data-simulator-position]').filter({
          has: page.locator(
            'a[href="/mesures/bouamrane-baisser-csg-jusquau-salaire-median/"]',
          ),
        });
        await expect(proposal.getByText('Candidature retirée')).toBeVisible();
      }
    });
  }
});

test('le thème expression montre le statut et le passage officiel du DSA', async ({
  page,
}) => {
  await page.goto('/numerique/');
  await page
    .getByRole('link', { name: /Liberté d’expression/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/numerique\/liberte-expression\/$/);
  await page.getByRole('link', { name: /DSA et modération/ }).click();
  const card = page.locator('article').filter({ hasText: 'Contester le DSA' });
  await expect(card.getByText('Les Patriotes', { exact: true })).toBeVisible();
  await expect(
    card.getByRole('link', { name: /Document du parti/ }),
  ).toHaveAttribute('href', /^https:\/\/les-patriotes\.fr\/.+#page=12$/);
  await page
    .getByText('Repères sur le DSA et la liberté d’expression', { exact: true })
    .click();
  await expect(
    page.getByRole('link', { name: /Déclaration de 1789/ }),
  ).toBeVisible();
});

test('un ancien lien de pagination retrouve les positions de Lisnard dans le dossier', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/numerique/liberte-expression/?page=2');
  const choice = page.getByLabel('Filtrer par candidature');
  await choice.focus();
  await choice.selectOption('lisnard');
  await expect(choice).toBeFocused();
  await expect(page).toHaveURL(/\?candidat=lisnard$/);
  const cards = page.locator('[data-expression-group] article:visible');
  const expected = [
    'lisnard-nov26-identifier-contenus-ia',
    'lisnard-nov29-refuser-label-information-public',
    'lisnard-rejeter-controle-prealable-sanction-judiciaire-abus-expression',
    'lisnard-refuser-regulation-influenceurs-arcom-seuil-audience',
    'lisnard-supprimer-subventions-presse',
  ];
  for (const id of expected)
    await expect(cards.locator(`h3 a[href="/mesures/${id}/"]`)).toBeVisible();
  await expect(
    page.locator(
      '[data-expression-candidate]:not([data-expression-candidate="lisnard"]):visible',
    ),
  ).toHaveCount(0);
  await expect(
    cards
      .filter({ hasText: 'Supprimer les subventions à la presse' })
      .getByRole('link', { name: /Publication d’origine/ }),
  ).toHaveAttribute('href', 'https://www.dailymotion.com/video/xapif4q');
  await page.reload();
  await expect(choice).toHaveValue('lisnard');
  await expect(
    cards.locator(`h3 a[href="/mesures/${expected[0]}/"]`),
  ).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  const dossiers = await (await request.get('/api/dossiers.json')).json();
  const expression = dossiers.digital.topics.find(
    ({ id }: { id: string }) => id === 'liberte-expression',
  );
  expect(expression.measureIds).toEqual(
    expect.arrayContaining([
      ...expected,
      'glucksmann-lutter-contre-concentration-medias-grands-actionnaires',
      'zemmour-abroger-lois-pleven-gayssot',
    ]),
  );
});

test('les trois groupes de liberté d’expression restent accessibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/numerique/liberte-expression/?page=2#digital-garanties');
    for (const name of [
      'DSA et modération',
      'Arcom et pluralisme',
      'Droit de publier et de créer',
    ])
      await expect(
        page.getByRole('heading', { name, exact: true }),
      ).toBeVisible();
    await expect(
      page.getByRole('link', {
        name: 'Identifier les contenus générés par l’intelligence artificielle',
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Supprimer les subventions à la presse' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});
