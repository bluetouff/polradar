import { expect, test } from '@playwright/test';

const question = 'Que proposent les candidats sur les retraites ?';
const retirement = '/mesures/place-publique-abroger-reforme-retraites-2023/';
const savedRevision = 'a'.repeat(40);

function reply(constraints?: object) {
  return {
    revisionDuSite: savedRevision,
    corpusVerifieLe: '2026-12-03',
    donnees: {
      contraintes: constraints,
      etat: 'documente',
      titre: 'Retraites dans les programmes',
      resultats: [
        {
          titre: 'Abroger la réforme de 2023',
          url: retirement,
          sources: [
            {
              document: 'Dossier retraites',
              url: '/questions/retraites-conditions-depart/',
            },
            {
              document: 'Passage de la proposition',
              url: retirement + '#version-1',
            },
          ],
        },
      ],
    },
  };
}

test('les filtres de la question sont envoyés ensemble après validation', async ({
  page,
}) => {
  const posts: Record<string, unknown>[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    const body = route.request().postDataJSON();
    posts.push(body);
    await route.fulfill({ json: reply(body.constraints) });
  });
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  await query.fill(question);
  await page.locator('#search-options summary').press('Enter');
  await page.locator('select[name=candidate]').selectOption('glucksmann');
  await page.locator('select[name=theme]').selectOption('retraites');
  await page.locator('select[name=type]').selectOption('mesure');
  await expect(
    page.getByRole('list', { name: 'Filtres actifs' }),
  ).toContainText('Raphaël Glucksmann');
  expect(posts).toEqual([]);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Retraites dans les programmes' }),
  ).toBeVisible();
  expect(posts).toEqual([
    {
      question,
      constraints: {
        candidates: ['glucksmann'],
        theme: 'retraites',
        type: 'mesure',
      },
      expectedRevision: expect.stringMatching(/^[a-f\d]{40}$/),
    },
  ]);
  await expect(page.locator('#answer-filters')).toContainText(
    'Raphaël Glucksmann · Retraites · Mesure',
  );
  expect(new URL(page.url()).hash).toBe('');
});

test('une réponse sans confirmation des filtres ne présente aucune preuve', async ({
  page,
}) => {
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({ json: reply() }),
  );
  await page.goto('/recherche/#candidate=glucksmann');
  const query = page.getByRole('searchbox');
  await query.fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Filtres documentaires indisponibles' }),
  ).toBeFocused();
  await expect(page.locator('#answer-results li')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Voir les résultats du catalogue' }),
  ).toBeVisible();
});

test('le retour puis le rechargement retrouvent la preuve ouverte et la révision sans renvoyer la question', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  let posts = 0;
  await page.route('**/api/v1/reponse', (route) => {
    posts++;
    return route.fulfill({ json: reply() });
  });
  await page.goto('/recherche/');
  const input = page.getByRole('searchbox');
  await input.fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const proof = page.getByRole('link', { name: 'Passage de la proposition' });
  await page.getByText('Autre source', { exact: true }).press('Enter');
  await expect(proof).toBeVisible();
  await proof.press('Enter');
  await expect(page).toHaveURL(retirement + '#version-1');
  await page.goBack();
  await expect(input).toHaveValue(question);
  await expect(proof).toBeInViewport();
  await expect(page.locator('#answer-saved')).toContainText(
    'édition antérieure',
  );
  expect(posts).toBe(1);
  await page.reload();
  await expect(input).toHaveValue(question);
  await expect(proof).toBeVisible();
  expect(posts).toBe(1);
  await page.getByRole('button', { name: 'Actualiser la réponse' }).click();
  await expect(
    page.getByRole('heading', { name: 'Retraites dans les programmes' }),
  ).toBeFocused();
  expect(posts).toBe(2);
  await page
    .getByRole('button', { name: 'Effacer le contexte de cet onglet' })
    .click();
  await expect(input).toHaveValue('');
  await expect(page.locator('#answer-panel')).toBeHidden();
  await page.reload();
  await expect(input).toHaveValue('');
  expect(posts).toBe(2);
});

test('le stockage refusé permet encore de revenir à une réponse dans cette page', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', {
      get() {
        throw new DOMException('Stockage refusé', 'SecurityError');
      },
    });
  });
  let posts = 0;
  await page.route('**/api/v1/reponse', (route) => {
    posts++;
    return route.fulfill({ json: reply() });
  });
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  await query.fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(page.locator('#answer-panel')).toBeVisible();
  await query.fill('CSG');
  await query.press('Enter');
  await expect(page.locator('#answer-panel')).toBeHidden();
  await page.goBack();
  await expect(query).toHaveValue(question);
  await expect(page.locator('#answer-panel')).toBeVisible();
  expect(posts).toBe(1);
});

test('la reprise d’un document dont le contexte a été effacé vide la question et la réponse', async ({
  page,
}) => {
  let posts = 0;
  await page.route('**/api/v1/reponse', (route) => {
    posts++;
    return route.fulfill({ json: reply() });
  });
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  await query.fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(page.locator('#answer-panel')).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.setItem(
      'polradar.search.context.v1',
      'efface:' + crypto.randomUUID(),
    );
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
  });
  await expect(query).toHaveValue('');
  await expect(page.locator('#answer-panel')).toBeHidden();
  expect(posts).toBe(1);
});

test('la réponse arrivée après pagination se restaure à la bonne page', async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let posts = 0;
  await page.route('**/api/v1/reponse', async (route) => {
    posts++;
    await waiting;
    const payload = reply();
    payload.donnees.titre = 'Propositions sur l’emploi';
    await route.fulfill({ json: payload });
  });
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  const topic = 'Que proposent les candidats sur l’emploi ?';
  await query.fill(topic);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const pager = page
    .getByRole('navigation', { name: 'Pagination des résultats' })
    .first();
  const current = pager.locator('[aria-current=page]');
  await pager.getByRole('link', { name: 'Page suivante' }).click();
  await expect(current).toHaveAttribute('aria-label', 'Page 2');
  release();
  const heading = page.getByRole('heading', {
    name: 'Propositions sur l’emploi',
  });
  await expect(heading).toBeVisible();
  await page.reload();
  await expect(query).toHaveValue(topic);
  await expect(current).toHaveAttribute('aria-label', 'Page 2');
  await expect(heading).toBeVisible();
  expect(posts).toBe(1);
});

test('les passages reprennent au même repère après retour sans retransmettre la question', async ({
  page,
}) => {
  const posts: Record<string, unknown>[] = [];
  await page.goto('/recherche/');
  const revision = await page
    .locator('#answer-panel')
    .getAttribute('data-revision');
  await page.route('**/api/v1/reponse', (route) => {
    const body = route.request().postDataJSON();
    posts.push(body);
    const offset = body.offset ?? 0;
    const value = reply(body.constraints);
    return route.fulfill({
      json: {
        ...value,
        revisionDuSite: revision,
        donnees: {
          ...value.donnees,
          intention: 'recherche',
          couverture: { suivant: offset + 3 },
        },
      },
    });
  });
  await page.getByRole('searchbox').fill('retraites');
  await page.locator('#search-options summary').press('Enter');
  await page.locator('#search-passages').click();
  await expect(page.locator('#answer-next')).toBeVisible();
  await page.locator('#answer-next').click();
  await expect(page.locator('#answer-results')).toHaveAttribute('start', '4');
  await page.locator('#answer-results a').first().click();
  await page.goBack();
  await expect(page.locator('#answer-results')).toHaveAttribute('start', '4');
  expect(posts).toHaveLength(2);
  await page.locator('#answer-next').click();
  await expect(page.locator('#answer-results')).toHaveAttribute('start', '7');
  expect(posts[2]).toMatchObject({
    mode: 'recherche',
    offset: 6,
    expectedRevision: revision,
  });
});

test('une sélection bornée annonce immédiatement sa couverture', async ({
  page,
}) => {
  await page.route('**/api/v1/reponse', (route) => {
    const body = route.request().postDataJSON(),
      envelope = reply(body.constraints);
    return route.fulfill({
      json: {
        ...envelope,
        donnees: {
          ...envelope.donnees,
          intention: 'proposition',
          motif: 'liste_bornee',
          etat: 'partiel',
          couverture: { total: 9, limite: 1 },
        },
      },
    });
  });
  await page.goto('/recherche/#theme=retraites');
  await page.getByRole('searchbox').fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(page.locator('#answer-explanation')).toHaveText(
    '9 propositions correspondent aux filtres. La première est affichée.',
  );
});
