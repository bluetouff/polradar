import { testOrigin } from './origin';
import { test, expect } from '@playwright/test';

test('les pages restent lisibles sur mobile et bureau', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [
      '/',
      '/candidats/',
      '/candidats/philippe/',
      '/comparer/',
      '/economie/',
      '/sources/',
    ]) {
      await page.goto(route);
      await expect(page.locator('h1')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow, `${route} à ${width}px`).toBe(false);
    }
  }
  expect(errors).toEqual([]);
});
test('le comparateur conserve une sélection de deux candidatures', async ({
  page,
}) => {
  await page.goto('/comparer/?theme=fiscalite&c=philippe,melenchon&archives=0');
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await expect(page.locator('#comparison-theme-title')).toHaveText(
    'Fiscalité & budget',
  );
  await page.locator('.quick-subject').selectOption('climat');
  await expect(page).toHaveURL(/theme=climat/);
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('#compare-theme')).toHaveValue('climat');
  await page.locator('#compare-candidate-0').selectOption('asselineau');
  await page.locator('#compare-advanced summary').press('Enter');
  await page
    .getByRole('checkbox', { name: 'Ajouter un troisième candidat' })
    .check();
  await expect(page.locator('#compare-candidate-2')).toHaveValue('');
  await page.locator('#compare-candidate-2').selectOption('roussel');
  await expect(page.locator('.comparison-card')).toHaveCount(3);
  const names = await page.locator('.comparison-card h3').allTextContents();
  expect(new Set(names).size).toBe(3);
});
test('les paramètres non reconnus restent du texte sans exécution', async ({
  page,
}) => {
  await page.goto(
    '/comparer/?theme=%3Cimg%20src=x%20onerror=alert(1)%3E&c=philippe,philippe,inconnu',
  );
  await expect(page.locator('.comparison-card')).toHaveCount(0);
  await expect(page.locator('#compare-theme')).toHaveValue('retraites');
  await expect(page.locator('#comparaison')).toBeHidden();
  expect(await page.locator('img[src=x]').count()).toBe(0);
});
test('recherche locale et absence de requêtes vers des tiers', async ({
  page,
}) => {
  const external: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith(`${testOrigin}/`))
      external.push(request.url());
  });
  await page.goto('/recherche/');
  await expect(
    page
      .locator('#search-discovery')
      .getByRole('link', { name: 'Retraites', exact: true }),
  ).toHaveAttribute('href', '/themes/retraites/');
  await expect(page.locator('#search-results .advanced-result')).toHaveCount(0);
  await page.getByRole('searchbox').fill('Philippe');
  await expect(
    page.locator('#search-results .advanced-result:visible').first(),
  ).toContainText('Philippe');
  await page.getByRole('searchbox').fill('aucunresultatpossible');
  await expect(page.locator('#resultats')).toHaveAttribute(
    'data-catalogue-state',
    'empty',
  );
  await expect(page.locator('#search-count')).toHaveText('Aucun résultat');
  expect(external).toEqual([]);
});

test('une question garde les deux candidats et restaure la comparaison précédente avec Retour', async ({
  page,
}) => {
  await page.goto('/comparer/');
  await expect(page.locator('#compare-candidate-0')).toHaveValue('');
  await expect(page.locator('#compare-candidate-1')).toHaveValue('');
  await expect(page.locator('#compare-candidate-2')).toBeHidden();
  await expect(page.locator('#comparaison')).toBeHidden();
  await page
    .locator('#compare-question')
    .selectOption('fiscalite-csg-salaires');
  await page.locator('#compare-candidate-0').selectOption('attal');
  await page.locator('#compare-candidate-1').selectOption('cheve');
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await expect(page.locator('#comparaison-attal')).toContainText('CSG');
  await expect(page.locator('#comparaison-cheve')).toContainText(
    'Position non documentée',
  );
  const citations = page.locator('#comparaison-attal .q-citations').first();
  await citations.locator('summary').click();
  await expect(citations.locator('a[href^="https://"]').first()).toBeVisible();
  await page
    .locator('#compare-question')
    .selectOption('retraites-conditions-depart');
  await expect(page).toHaveURL(/question=retraites-conditions-depart/);
  await expect(page.locator('#compare-candidate-0')).toHaveValue('attal');
  await expect(page.locator('#compare-candidate-1')).toHaveValue('cheve');
  await page.goBack();
  await expect(page.locator('#compare-question')).toHaveValue(
    'fiscalite-csg-salaires',
  );
  await expect(page.locator('#comparaison-attal')).toContainText('CSG');
});

test('les réponses détaillées conservent la sélection et les choix du comparateur', async ({
  page,
}) => {
  const pages: URL[] = [];
  page.on('request', (request) => {
    if (request.isNavigationRequest()) pages.push(new URL(request.url()));
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(
    '/comparer/?theme=fiscalite&c=attal,cheve&count=3&archives=1&question=fiscalite-csg-salaires',
  );
  await expect(page.locator('#compare-theme')).toBeHidden();
  await expect(page.locator('#comparison-positions')).toContainText(
    'Supprimer la CSG sur les salaires ou les revenus d’activité',
  );
  await expect(page.locator('#comparison-positions')).toContainText(
    'Gabriel Attal',
  );
  await page
    .getByRole('tablist', { name: 'Candidats comparés' })
    .getByRole('tab', { name: 'Joël Chevé', exact: true })
    .click();
  const reviewed = page.locator('#comparaison-cheve');
  await expect(reviewed).toContainText('Document examiné');
  await expect(
    reviewed.getByRole('link', { name: /remontée citoyenne/i }),
  ).toBeVisible();
  await page.locator('#compare-question-detail').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Faut-il baisser ou supprimer la CSG sur les revenus du travail ?',
  );
  await page.getByRole('link', { name: /Reprendre la comparaison/ }).click();
  await expect(page.locator('#compare-candidate-0')).toHaveValue('attal');
  await expect(page.locator('#compare-candidate-1')).toHaveValue('cheve');
  await expect(page.locator('#compare-candidate-2')).toBeVisible();
  await expect(page.locator('#comparison-cards')).toHaveAttribute(
    'data-count',
    '2',
  );
  await page.locator('#compare-question').selectOption('');
  await expect(page.locator('#compare-theme')).toHaveValue('fiscalite');
  await expect(page.locator('#compare-archives')).toBeChecked();
  expect(
    pages.slice(1).every(({ searchParams }) => !searchParams.has('c')),
  ).toBe(true);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(360);
});

test('les graphiques séparent les seuils d’âge qui répondent à des règles différentes', async ({
  page,
}) => {
  await page.goto(
    '/comparer/?question=retraites-conditions-depart&c=melenchon,philippe,retailleau',
  );
  const targetAge = page.locator('.metric-panel').filter({
    has: page.getByRole('heading', { name: 'Âge de départ cible' }),
  });
  await expect(targetAge.locator('.metric-row span')).toHaveText([
    'Jean-Luc Mélenchon',
    'Édouard Philippe',
  ]);
  await expect(page.locator('#comparaison-retailleau')).toContainText('63 ans');
});

test('la recherche ignore un index qui ne correspond pas à sa page', async ({
  page,
}) => {
  await page.route(/\/api\/recherche(?:-compacte\.bin|\.json)$/, (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto('/recherche/');
  await page.getByRole('searchbox').fill('Philippe');
  await expect(page.locator('#resultats')).toHaveAttribute(
    'data-catalogue-state',
    'incompatible',
  );
  await expect(page.locator('#search-count')).toContainText(
    'Actualisez la page',
  );
  await expect(page.locator('#search-results .advanced-result')).toHaveCount(0);
});
test('une erreur de chargement préserve la comparaison initiale', async ({
  page,
}) => {
  let downloads = 0;
  await page.route('**/data/comparateur/*.json', (route) => {
    downloads++;
    return route.abort();
  });
  await page.goto('/comparer/');
  await page.locator('#compare-candidate-0').selectOption('philippe');
  await expect(page.locator('#comparison-feedback')).toContainText(
    'deuxième candidature',
  );
  expect(downloads).toBe(0);
  await page.locator('#compare-candidate-1').selectOption('roussel');
  await expect(page.locator('#comparison-feedback')).toContainText(
    'n’a pas pu être chargé',
  );
  await expect(page.locator('.comparison-card')).toHaveCount(0);
});
for (const [path, form, input] of [
  ['/', '[data-cover-search]', '#cover-query'],
  ['/recherche/', '#search-form', '#search-query'],
  ['/comparer/', '#compare-form', '#compare-question'],
]) {
  test(`les contrôles de ${path} gardent leur place pendant le chargement`, async ({
    page,
  }) => {
    const home = path === '/';
    if (home) await page.setViewportSize({ width: 390, height: 844 });
    const choices = page.locator('.home-choices');
    const choicesTop = () =>
      choices.evaluate(
        (element) => element.getBoundingClientRect().top + scrollY,
      );
    let choicesBefore;
    let release!: () => void;
    const scripts = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/*.js', async (route) => {
      await scripts;
      await route.continue();
    });
    try {
      await page.goto(path, { waitUntil: 'commit' });
      await expect(page.locator(form)).toBeVisible();
      await expect(page.locator(form)).toHaveJSProperty('inert', true);
      await page.locator(input).evaluate((element) => element.focus());
      await expect(page.locator(input)).not.toBeFocused();
      if (home) {
        await choices.waitFor();
        await page.waitForFunction(() =>
          [
            ...document.querySelectorAll<HTMLLinkElement>(
              'link[rel="stylesheet"]',
            ),
          ].every((link) => link.sheet !== null),
        );
        await page.evaluate(() => document.fonts.ready);
        choicesBefore = await choicesTop();
      }
    } finally {
      release();
    }
    await expect(page.locator(form)).toHaveJSProperty('inert', false);
    if (home) expect(await choicesTop()).toBe(choicesBefore);
    await page.locator(input).focus();
    await expect(page.locator(input)).toBeFocused();
  });
}
test('la comparaison initiale reste accessible sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${testOrigin}/comparer/`);
  await expect(page.locator('.comparison-card')).toHaveCount(0);
  await expect(page.locator('noscript')).toBeVisible();
  await expect(page.locator('#compare-form')).toBeHidden();
  await page.goto(`${testOrigin}/recherche/`);
  await expect(page.locator('#search-form')).toBeHidden();
  await expect(page.locator('noscript a').first()).toBeVisible();
  await context.close();
});

test('la recherche depuis l’accueil conserve la saisie hors de l’adresse', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  const input = page.getByRole('searchbox', {
    name: 'Que voulez-vous comprendre ?',
  });
  await input.fill('suppression de la CSG');
  await input.press('Enter');
  await expect(page).toHaveURL(/\/recherche\/$/);
  await expect(page.locator('#search-results')).toContainText('CSG');
  expect(requests.every((url) => new URL(url).origin === testOrigin)).toBe(
    true,
  );
  expect(requests.every((url) => !url.includes('suppression'))).toBe(true);
  await page.getByRole('searchbox').fill('demandeabsenteabcd123');
  await expect(
    page.getByRole('heading', { name: 'Aucun résultat' }),
  ).toBeVisible();
  await page
    .getByRole('button', { name: 'Réinitialiser la recherche' })
    .click();
  await expect(page.getByRole('searchbox')).toBeFocused();
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('le comparateur exporte la sélection et ses références depuis le navigateur', async ({
  page,
}) => {
  await page.goto('/comparer/?c=philippe,melenchon');
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await page.locator('.programme-tools summary').press('Enter');
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en JSON' }).click();
  const download = await waiting;
  const stream = await download.createReadStream();
  expect(stream).not.toBeNull();
  const parts: Buffer[] = [];
  for await (const part of stream!) parts.push(Buffer.from(part));
  const selection = JSON.parse(Buffer.concat(parts).toString('utf8'));
  expect(selection.candidates).toEqual(['philippe', 'melenchon']);
  expect(selection.theme).toBe('retraites');
  expect(selection.measures.length).toBeGreaterThan(1);
  expect(
    selection.measures
      .flatMap(
        (measure: { sourceRefs: { sourceId: string }[] }) => measure.sourceRefs,
      )
      .every(({ sourceId }: { sourceId: string }) =>
        selection.sources.some(({ id }: { id: string }) => id === sourceId),
      ),
  ).toBe(true);
});
