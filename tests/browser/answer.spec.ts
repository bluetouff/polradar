import { expect, test } from '@playwright/test';

const revision = '867cd0601aa35c3dd18b62ef554cf76b2624b433';
const education = 'Que propose Jean-Luc Mélenchon pour les élèves par classe ?';
const measureTitle =
  'Réduire le nombre d’élèves par classe et abroger le « choc des savoirs »';
const programme =
  'https://melenchon2027.fr/programme/livre/le-gout-du-futur-aux-nouvelles-frontieres-de-l-humanite/chapitre2';
const locator =
  'Chapitre 2, « Reconstruire une école globale pour l’égalité et l’émancipation », point sur le nombre d’élèves par classe';

test('la recherche rend le dossier et la source du statut accessibles directement', async ({
  page,
}) => {
  const question = 'Biographie de Teddy Riner';
  const url = '/candidats/riner/';
  const proof = 'https://www.equipedefrance.com/athlete/teddy-riner';
  const fact =
    'Teddy Riner a remporté cinq titres olympiques jusqu’aux Jeux de Paris 2024.';
  await page.route('**/api/v1/reponse', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ question });
    await route.fulfill({
      json: {
        donnees: {
          etat: 'documente',
          intention: 'candidature',
          titre: 'Teddy Riner',
          resultats: [
            {
              id: 'riner',
              titre: 'Teddy Riner',
              statut: 'Déclarée',
              url: 'https://polradar.fr' + url,
              biographie: [
                {
                  texte: fact,
                  source: {
                    document: 'Équipe de France · Teddy Riner',
                    url: proof,
                    passage: 'Palmarès olympique',
                  },
                },
              ],
              sources: [
                {
                  id: 'riner-annonce-personnelle',
                  document: 'Annonce de candidature',
                  url: 'https://x.com/teddyriner/status/2119740524064322005',
                },
              ],
            },
          ],
          liens: [
            {
              libelle: 'Voir la source du statut dans le dossier',
              url: 'https://polradar.fr' + url + '#source-du-statut',
            },
          ],
        },
      },
    });
  });
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  await query.fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const answer = page.locator('#answer-panel');
  await expect(
    answer.getByRole('heading', { name: 'Teddy Riner' }),
  ).toBeFocused();
  await expect(answer.getByText('Déclarée', { exact: true })).toBeVisible();
  await expect(answer.getByText(fact, { exact: true })).toBeVisible();
  await expect(
    answer.getByRole('link', { name: /Équipe de France/ }),
  ).toHaveAttribute('href', proof);
  await expect(
    answer.getByRole('link', { name: 'Lire la fiche' }),
  ).toHaveAttribute('href', url);
  await expect(
    answer.getByRole('link', { name: /Annonce de candidature/ }),
  ).toHaveAttribute(
    'href',
    'https://x.com/teddyriner/status/2119740524064322005',
  );
  await answer
    .getByRole('link', { name: 'Voir la source du statut dans le dossier' })
    .click();
  await expect(
    page.locator('#source-du-statut').getByRole('link').first(),
  ).toBeVisible();
});

test('la demande explicite conserve le lien versionné et le passage vérifiable', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(reference: string) {
          document.documentElement.dataset.copiedReference = reference;
        },
      },
    });
  });
  const requests: string[] = [];
  const posted: unknown[] = [];
  page.on('request', (request) => requests.push(request.url()));
  // Preview n’installe pas le service Go. La réponse reproduit la fiche publique.
  await page.route('**/api/v1/reponse', async (route) => {
    expect(route.request().method()).toBe('POST');
    expect(route.request().headers()['content-type']).toBe('application/json');
    posted.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        versionContrat: 1,
        corpusVerifieLe: '2026-11-25',
        revisionDuSite: revision,
        revisionDuService: revision,
        sansResultat: false,
        donnees: {
          etat: 'documente',
          intention: 'proposition',
          titre: 'Propositions documentées',
          explication:
            'Les propositions ci-dessous sont accompagnées de leur source.',
          couverture: {
            perimetre: 'Corpus des propositions',
            total: 1,
            limite: 3,
            url: '/mesures/',
          },
          liens: [
            { libelle: 'Parcourir les mesures', url: '/mesures/' },
            { libelle: 'Lien externe de recette', url: 'https://example.org/' },
          ],
          resultats: [
            {
              id: 'melenchon-education-2',
              titre: measureTitle,
              auteur: 'Jean-Luc Mélenchon',
              statut: 'campagne',
              url: 'https://polradar.fr/mesures/melenchon-education-2/#version-3',
              resume:
                'Le programme donne la priorité à la maternelle et aux réseaux d’éducation prioritaire (REP).',
              sources: [
                {
                  id: 'lfi-school',
                  document: 'L’Avenir en commun : éducation et savoirs',
                  url:
                    programme +
                    '#:~:text=R%C3%A9duire%20partout%20les%20effectifs%20par%20classe',
                  passage: locator,
                  publication: '2026-11-06',
                  consultation: '2026-11-24',
                },
                {
                  id: 'lfi-school',
                  document: 'L’Avenir en commun : éducation et savoirs',
                  url: programme + '#:~:text=choc%20des%20savoirs',
                  passage:
                    'Même section, point sur l’abrogation du « choc des savoirs »',
                  publication: '2026-11-06',
                  consultation: '2026-11-24',
                },
              ],
              chiffres: [],
            },
          ],
        },
      },
    });
  });

  await page.goto('/');
  const homeQuery = page.getByRole('searchbox', {
    name: 'Que voulez-vous comprendre ?',
  });
  const homeAnswer = page.getByRole('button', {
    name: 'Obtenir une réponse sourcée',
  });
  const transmissionNotice = 'Envoie la question au serveur de Polradar';
  const privacyNotice = page.getByText(
    'La recherche dans le catalogue reste dans votre navigateur.',
  );
  await expect(privacyNotice).toHaveCount(0);
  await expect(homeQuery).not.toHaveAttribute('aria-describedby');
  for (const width of [1440, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(homeAnswer).toHaveAccessibleDescription(transmissionNotice);
    await expect(homeAnswer.getByText(transmissionNotice)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await homeQuery.fill(education);
  expect(posted).toEqual([]);
  await page
    .getByRole('button', { name: 'Rechercher des documents' })
    .press('Tab');
  await expect(homeAnswer).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/recherche\/$/);
  await expect(
    page.getByRole('searchbox', { name: 'Rechercher dans Polradar' }),
  ).toHaveValue(education);
  await expect(privacyNotice).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Propositions documentées' }),
  ).toBeFocused();
  expect(posted).toEqual([{ question: education }]);
  expect(
    requests.every((value) => {
      const sent = new URL(value);
      return (
        sent.origin === baseURL && !sent.searchParams.has('q') && !sent.hash
      );
    }),
  ).toBe(true);
  await expect(page.getByText(locator, { exact: true })).toBeVisible();
  await expect(
    page.locator('#answer-panel').getByRole('link', { name: measureTitle }),
  ).toHaveAttribute('href', '/mesures/melenchon-education-2/#version-3');
  const firstSource = page
    .getByRole('link', { name: /L’Avenir en commun/ })
    .first();
  await expect(firstSource).toHaveAttribute('rel', 'noopener noreferrer');
  await page
    .getByRole('button', { name: /Copier la référence de L’Avenir en commun/ })
    .first()
    .click();
  await expect(page.getByText('Référence copiée.')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute(
    'data-copied-reference',
    new RegExp(locator),
  );
  await page.getByText('Autre source', { exact: true }).click();
  await expect(
    page.getByText(
      'Même section, point sur l’abrogation du « choc des savoirs »',
    ),
  ).toBeVisible();
  await page.getByText('Couverture et édition', { exact: true }).click();
  await expect(page.getByText(revision.slice(0, 12))).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Signaler une erreur' }),
  ).toHaveAttribute('href', '/methode/#signaler-erreur');
  await expect(
    page.getByRole('link', { name: 'Lien externe de recette' }),
  ).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.goBack();
  await expect(homeQuery).toBeVisible();
  expect(posted).toEqual([{ question: education }]);
});

test('une précision absente renvoie au document examiné au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const source = 'https://www.edouardphilippe.fr/programme/energie';
  await page.route('**/api/v1/reponse', async (route) => {
    await route.fulfill({
      json: {
        donnees: {
          etat: 'sans-resultat',
          motif: 'precision_absente_du_document',
          explication: 'Le programme ne donne aucun nombre de parcs éoliens.',
          absence: {
            portee: 'document',
            valeur: 'Nombre de parcs éoliens non précisé',
            urlSource: source,
          },
          resultats: [],
          liens: [{ libelle: 'Volet énergie', url: source }],
          couverture: { url: source },
        },
      },
    });
  });
  await page.goto('/demander/');
  const query = page.getByRole('searchbox');
  await query.fill('Quel nombre de parcs éoliens dans le volet énergie ?');
  await query.press('Enter');
  const panel = page.locator('#answer-panel');
  await expect(
    panel.getByRole('heading', { name: 'Précision absente du document' }),
  ).toBeFocused();
  const proof = panel.getByRole('link', { name: /Lire le document examiné/ });
  await expect(proof).toHaveAttribute('href', source);
  await expect(proof).toHaveAttribute('rel', 'noopener noreferrer');
  await page.keyboard.press('Tab');
  await expect(
    panel.getByRole('button', { name: 'Modifier la question' }),
  ).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(proof).toBeFocused();
  await expect(panel.locator('#answer-results li')).toHaveCount(0);
});

test('un manque documentaire puis une panne laissent une recherche locale utilisable', async ({
  page,
}) => {
  const question = 'Quelle décision porte sur les vols habités vers Neptune ?';
  await page.route('**/api/v1/reponse', async (route) => {
    if (route.request().postDataJSON().question === question) {
      await route.fulfill({
        json: {
          versionContrat: 1,
          corpusVerifieLe: '2026-11-25',
          revisionDuSite: revision,
          sansResultat: true,
          donnees: {
            etat: 'sans-resultat',
            titre: 'Propositions documentées',
            explication:
              'Les propositions indexées ne contiennent pas cette expression.',
            couverture: {
              perimetre: 'Corpus des propositions',
              total: 0,
              limite: 3,
              url: '/mesures/',
            },
            resultats: [],
            liens: [{ libelle: 'Explorer les thèmes', url: '/themes/' }],
          },
        },
      });
    } else {
      // Une édition statique peut précéder l’installation du service compatible.
      await route.fulfill({
        status: 405,
        contentType: 'application/json',
        body: '{}',
      });
    }
  });
  await page.goto('/demander/');
  await page.getByRole('searchbox').fill(question);
  await page.getByRole('button', { name: 'Obtenir la réponse' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Aucune pièce retrouvée dans le périmètre consulté',
    }),
  ).toBeFocused();
  await expect(
    page.getByRole('link', { name: 'Explorer les thèmes' }),
  ).toHaveAttribute('href', '/themes/');
  await expect(page.locator('#answer-results li')).toHaveCount(0);

  const example = 'Quelles sont les propositions numériques de Juan Branco ?';
  await page.getByRole('button', { name: example }).click();
  await expect(page.getByRole('searchbox')).toHaveValue(example);
  await expect(page.locator('#answer-panel')).toBeHidden();
  await page.getByRole('searchbox').press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Réponse documentaire indisponible' }),
  ).toBeFocused();
  await page
    .getByRole('link', { name: 'Rechercher dans ce navigateur' })
    .click();
  await expect(page).toHaveURL(/\/recherche\/#q=/);
  await expect(page.getByRole('searchbox')).toHaveValue(example);
});

test('la réponse documentaire indique la version citée et la version courante', async ({
  page,
}) => {
  const id = 'branco-salaires-enseignants-debut-carriere';
  const base = `/mesures/${id}/`;
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'partiel',
          explication: 'La comparaison conserve la version citée.',
          resultats: [
            {
              id,
              titre: 'Juan Branco · Salaire de début de carrière',
              url: base + '#version-1',
              relation: {
                qualification: 'reponse',
                statut: 'version-depassee',
                versionCitee: id + '-v1',
                versionCourante: id + '-v2',
                dateVersionCitee: '2026-11-17',
                dateVersionCourante: '2026-11-25',
                regleVersion: 'version-citee',
                justification:
                  'Le programme donne le montant de début de carrière.',
              },
              sources: [
                {
                  id: 'branco-voie-pdf',
                  document: 'La Voie, programme intégral',
                  url: 'https://ruches.org/projet-1784217879253.pdf#page=37',
                  passage: 'Page 37 du PDF',
                },
              ],
              comparaison: {
                supplementaires: [
                  {
                    id: 'lepen-retraites-age-carriere',
                    titre: 'Départ selon le début de carrière',
                    url: '/mesures/lepen-retraites-age-carriere/#version-1',
                    statut: 'campagne',
                    relation: {
                      qualification: 'reponse',
                      statut: 'version-depassee',
                      versionCitee: 'lepen-retraites-age-carriere-v1',
                      versionCourante: 'lepen-retraites-age-carriere-v2',
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    }),
  );
  await page.goto('/demander/');
  await page
    .getByRole('searchbox')
    .fill(
      'Compare Juan Branco et Nicolas Dupont-Aignan sur les salaires des enseignants.',
    );
  await page.getByRole('button', { name: 'Obtenir la réponse' }).click();
  const primary = page.locator('#answer-result-0 > .answer-relation');
  await expect(
    primary.getByText('Réponse à la question', { exact: true }),
  ).toBeVisible();
  await expect(primary).toContainText(
    'Version citée observée le 17 novembre 2026',
  );
  await expect(primary).toContainText('observée le 25 novembre 2026');
  await expect(
    page.getByRole('link', {
      name: 'Juan Branco · Salaire de début de carrière',
    }),
  ).toHaveAttribute('href', base + '#version-1');
  await expect(
    primary.getByRole('link', { name: 'Lire la version actuelle' }),
  ).toHaveAttribute('href', base + '#version-2');
  await expect(page.getByText('Page 37 du PDF', { exact: true })).toBeVisible();
  const supplements = page
    .locator('details')
    .filter({ hasText: 'Autres passages pour cette candidature' });
  const summary = supplements.locator('summary');
  await summary.focus();
  await summary.press('Enter');
  await expect(
    supplements.getByText('Version citée antérieure', { exact: false }),
  ).toBeVisible();
  await expect(
    supplements.getByRole('link', { name: 'Lire la version actuelle' }),
  ).toHaveAttribute('href', '/mesures/lepen-retraites-age-carriere/#version-2');
});

test('la réponse nucléaire précise le sujet et distingue le retrait de l’orientation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const source = 'https://www.youtube.com/watch?v=r5lXtDVGAIg';
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'partiel',
          intention: 'proposition',
          titre: 'Propositions sur le nucléaire',
          explication:
            'Cherchez-vous la production d’électricité nucléaire ou la dissuasion militaire ?',
          couverture: { total: 98, limite: 3 },
          liens: [
            {
              libelle: 'Production d’électricité nucléaire',
              url: '/questions/climat-production-nucleaire/',
            },
          ],
          resultats: [
            {
              id: 'bouamrane-nucleaire-geothermie-sortie-fossiles',
              titre: 'Nucléaire, géothermie et sortie progressive des fossiles',
              auteur: 'Karim Bouamrane',
              statut: 'orientation',
              statutCandidature: 'Candidature retirée',
              statutCandidatureActuel: 'Candidature retirée',
              dateRetrait: '2026-12-03',
              sourceStatut: source,
            },
          ],
        },
      },
    }),
  );
  await page.goto('/demander/');
  const query = page.getByRole('searchbox');
  await query.fill('Que proposent les candidats sur le nucléaire ?');
  await query.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Propositions sur le nucléaire' }),
  ).toBeFocused();
  const panel = page.locator('#answer-panel');
  await expect(
    panel.getByText('Réponse partielle', { exact: true }),
  ).toBeVisible();
  await expect(panel.locator('#answer-explanation')).toContainText(
    'ou la dissuasion militaire',
  );
  const result = panel.locator('#answer-result-0');
  await expect(result.getByText('Karim Bouamrane · Orientation')).toBeVisible();
  await expect(
    result.getByText('Candidature retirée', { exact: true }),
  ).toBeVisible();
  await expect(result.locator('time')).toHaveAttribute(
    'datetime',
    '2026-12-03',
  );
  await expect(
    result.getByRole('link', { name: /Source du retrait/ }),
  ).toHaveAttribute('href', source);
  await expect(
    panel.getByRole('link', { name: 'Production d’électricité nucléaire' }),
  ).toHaveAttribute('href', '/questions/climat-production-nucleaire/');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('la recherche garde le catalogue et la saisie quand le service documentaire est indisponible', async ({
  page,
}) => {
  let questions = 0;
  await page.route('**/api/v1/reponse', async (route) => {
    questions++;
    await route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/recherche/');
  const input = page.getByRole('searchbox');
  await input.fill('Philippe');
  await input.press('Enter');
  await expect(page.locator('#search-results')).toContainText(
    'Édouard Philippe',
  );
  await input.fill('Que proposent les candidats sur les retraites ?');
  expect(questions).toBe(0);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Réponse documentaire indisponible' }),
  ).toBeFocused();
  await expect(page.locator('#search-results')).toContainText(/retraites/i);
  await expect(page).toHaveURL(/\/recherche\/$/);
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect.poll(() => questions).toBe(2);
  await page.goBack();
  await expect(input).toHaveValue('Philippe');
  await expect(page.locator('#answer-panel')).toBeHidden();
  expect(questions).toBe(2);
});

test('la touche Entrée dans le catalogue conserve une question dans le navigateur', async ({
  page,
}) => {
  let posts = 0;
  await page.route('**/api/v1/reponse', (route) => {
    posts++;
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/recherche/');
  const search = page.getByRole('searchbox');
  await search.fill('Que proposent les candidats sur les retraites ?');
  await search.press('Enter');
  await expect(page.locator('#search-results')).toContainText(/retraites/i);
  await expect(page.locator('#resultats')).toBeFocused();
  expect(posts).toBe(0);
  await expect(page.locator('#answer-panel')).toBeHidden();
});

test('les pistes ne sont pas des preuves, y compris avec le service précédent', async ({
  page,
}) => {
  const url = '/questions/retraites-conditions-depart/';
  for (const legacy of [true, false]) {
    const handler = (route: import('@playwright/test').Route) =>
      route.fulfill({
        json: {
          donnees: {
            etat: legacy ? 'partiel' : 'sans-resultat',
            motif: 'pieces_connexes',
            explication:
              'Je n’ai trouvé aucun élément qui établit cette demande dans le corpus.',
            resultats: legacy ? [{ titre: 'Dossier retraites', url }] : [],
            pistes: legacy
              ? undefined
              : [{ libelle: 'Dossier retraites', url }],
          },
        },
      });
    await page.route('**/api/v1/reponse', handler);
    await page.goto('/recherche/');
    await page
      .getByRole('searchbox')
      .fill('Qui propose la retraite à 80 ans ?');
    await page
      .getByRole('button', { name: 'Obtenir une réponse sourcée' })
      .click();
    await expect(page.locator('#answer-panel')).toHaveAttribute(
      'data-state',
      'sans-resultat',
    );
    await expect(page.locator('#answer-results li')).toHaveCount(0);
    await expect(
      page.getByRole('heading', {
        name: 'Des pistes à consulter, sans réponse établie',
      }),
    ).toBeVisible();
    const related = page.getByRole('region', {
      name: 'Pistes de consultation',
    });
    await expect(
      related.getByRole('link', { name: 'Dossier retraites' }),
    ).toHaveAttribute('href', url);
    await page.unroute('**/api/v1/reponse', handler);
  }
});

test('la réponse composée garde séparés le passage étayé et le volet vide', async ({
  page,
}) => {
  const documented = 'Durée légale du travail';
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'partiel',
          intention: 'dossier',
          explication: 'Consultez les deux volets.',
          resultats: [{ titre: documented, url: '/economie/simulateurs/' }],
          volets: [
            {
              etat: 'documente',
              explication: 'Durée du travail documentée.',
              indicesResultats: [0],
            },
            {
              etat: 'sans-resultat',
              explication:
                'Montant non établi dans le corpus. <em>Note de lecture</em>',
              indicesResultats: [],
            },
          ],
        },
      },
    }),
  );
  await page.goto('/recherche/');
  await page
    .getByRole('searchbox')
    .fill('Quelle est la durée légale ? Quel montant est prévu ?');
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const parts = page.getByRole('region', { name: 'Volets de la demande' });
  await expect(
    parts.getByText('Montant non établi dans le corpus.'),
  ).toBeVisible();
  await expect(parts.getByText('<em>Note de lecture</em>')).toBeVisible();
  await expect(parts.locator('em')).toHaveCount(0);
  await parts.getByRole('link', { name: documented }).click();
  await expect(page.locator('#answer-result-0')).toBeFocused();
  await expect(page).toHaveURL('/recherche/');
});

test('une demande annulée restitue le focus et garde le catalogue utilisable', async ({
  page,
}) => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/reponse', async (route) => {
    await waiting;
    await route.abort();
  });
  await page.goto('/recherche/');
  const search = page.getByRole('searchbox');
  try {
    await search.fill('Que proposent les candidats sur les retraites ?');
    await page
      .getByRole('button', { name: 'Obtenir une réponse sourcée' })
      .click();
    await page.getByRole('button', { name: 'Annuler la demande' }).click();
    await expect(search).toBeFocused();
    await expect(page.locator('#answer-progress')).toHaveText(
      'Demande annulée.',
    );
    await expect(page.locator('#answer-panel')).toBeHidden();
    await expect(page.locator('#search-results')).toContainText(/retraites/i);
  } finally {
    release();
  }
});

test('les liens du catalogue gardent le parcours utilisable sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(new URL('/recherche/', baseURL).href);
    await expect(
      page.getByRole('heading', { name: 'Catalogue sans JavaScript' }),
    ).toBeVisible();
    await page.goto(new URL('/demander/', baseURL).href);
    await expect(
      page.getByRole('heading', { name: 'Demander à Polradar' }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Obtenir la réponse' }),
    ).toHaveCount(0);
    await page.getByRole('link', { name: 'Catalogue et filtres' }).click();
    await expect(
      page.getByRole('heading', { name: 'Catalogue sans JavaScript' }),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('un exemple demande une réponse en un seul geste et garde le catalogue accessible', async ({
  page,
}) => {
  const question = 'Que proposent les candidats sur les retraites ?';
  const posted: unknown[] = [];
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**/api/v1/reponse', async (route) => {
    posted.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        versionContrat: 1,
        revisionDuSite: revision,
        donnees: {
          intention: 'proposition',
          etat: 'partiel',
          titre: 'Retraites dans les programmes',
          explication: 'Une partie des propositions indexées est affichée.',
          couverture: { total: 6, perimetre: 'Mesures sur les retraites' },
          resultats: [
            {
              titre: 'Abroger la réforme des retraites de 2023',
              url: '/mesures/place-publique-abroger-reforme-retraites-2023/',
            },
          ],
        },
      },
    });
  });
  await page.goto('/recherche/');
  const query = page.getByRole('searchbox');
  const example = page.getByRole('button', { name: question });
  await example.focus();
  await example.press('Enter');
  await expect(query).toHaveValue(question);
  expect(posted).toEqual([]);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Retraites dans les programmes' }),
  ).toBeFocused();
  await expect(
    page.getByText('Réponse partielle', { exact: true }),
  ).toBeVisible();
  expect(posted).toEqual([{ question }]);
  await page
    .getByRole('button', { name: 'Voir les résultats du catalogue' })
    .click();
  await expect(page.locator('#resultats')).toBeFocused();
  await expect(page.locator('#search-results')).toContainText(/retraites/i);
  await page.getByRole('button', { name: 'Modifier la question' }).click();
  await expect(query).toBeFocused();
  await expect(page).toHaveURL(/\/recherche\/$/);
});

test('la preuve d’une date ouvre la source associée sans réinitialiser la recherche', async ({
  page,
}) => {
  const question =
    'La brève sur la réunion à Lille avec Selma Labib et Gaël Quirante a deux dates. Donne séparément celle de l’événement et celle de la publication sur Polradar.';
  await page.setViewportSize({ width: 360, height: 800 });
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        versionContrat: 1,
        revisionDuSite: revision,
        donnees: {
          intention: 'breve',
          etat: 'documente',
          titre: 'Brèves de campagne',
          resultats: [
            {
              titre:
                'Réunion publique à Lille, avec Selma Labib et Gaël Quirante',
              url: '/breves/veille-ff5018354e92a975326f/',
              sources: [
                {
                  id: 'breve',
                  document: 'Brève Polradar',
                  url: 'https://polradar.fr/breves/veille-ff5018354e92a975326f/',
                },
                {
                  id: 'annonce',
                  document: 'Annonce de la réunion',
                  url: 'https://npa-revolutionnaires.org/articles/reunion-publique-a-lille-avec-selma-labib-et-gael-quirante',
                  passage: 'Vendredi 11 décembre à 19 h',
                },
              ],
              chiffres: [
                {
                  libelle: 'Date de l’événement',
                  valeur: '2026-12-11',
                  sourceId: 'annonce',
                },
              ],
            },
          ],
        },
      },
    }),
  );
  await page.goto('/recherche/');
  const input = page.getByRole('searchbox');
  await input.fill(question);
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const panel = page.locator('#answer-panel');
  await expect(panel.locator('time[datetime="2026-12-11"]')).toHaveText(
    '11 décembre 2026',
  );
  await expect(page.getByText('Vendredi 11 décembre à 19 h')).toBeHidden();
  const proof = panel.getByRole('button', {
    name: 'Voir la source : Date de l’événement',
  });
  await proof.focus();
  await proof.press('Enter');
  await expect(panel.locator('#answer-source-0-1')).toBeFocused();
  await expect(
    panel.getByRole('link', { name: /Annonce de la réunion/ }),
  ).toBeVisible();
  await expect(input).toHaveValue(question);
  await expect(page).toHaveURL(/\/recherche\/$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test('un chiffre ouvre le bon passage quand un même document apparaît deux fois', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const sourcePage = 'https://www.edouardphilippe.fr/programme/handicap';
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'documente',
          titre: 'Propositions documentées',
          resultats: [
            {
              titre: 'Soutenir les aidants',
              sources: [
                {
                  id: 'handicap',
                  document: 'Droits des aidants',
                  url: sourcePage + '#droits',
                },
                {
                  id: 'handicap',
                  document: 'Durée du répit',
                  url: sourcePage + '#repit',
                },
              ],
              chiffres: [
                {
                  libelle: 'Durée du répit',
                  valeur: '15',
                  unite: 'jours/an',
                  valeurCitable: '15 jours par an',
                  sourceId: 'handicap',
                  urlSource: sourcePage + '#repit',
                },
              ],
            },
          ],
        },
      },
    }),
  );
  await page.goto('/demander/');
  const query = page.getByRole('searchbox');
  await query.fill('Combien de jours de répit par an pour les aidants ?');
  await query.press('Enter');
  const panel = page.locator('#answer-panel');
  await expect(
    panel.getByText('15 jours par an', { exact: true }),
  ).toBeVisible();
  const proof = panel.getByRole('button', {
    name: 'Voir la source : Durée du répit',
  });
  await proof.focus();
  await proof.press('Enter');
  await expect(panel.locator('#answer-source-0-1')).toBeFocused();
  await expect(
    panel.getByRole('link', { name: /Durée du répit/ }),
  ).toHaveAttribute('href', sourcePage + '#repit');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('les preuves distinguent deux repères de même URL et signalent les attributions incertaines', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const url = 'https://example.org/rapport.pdf';
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'partiel',
          titre: 'Documents retrouvés',
          resultats: [
            {
              titre: 'Rapport sur les ports',
              sources: [
                { id: 'rapport', document: 'Rapport', url, passage: 'Page 1' },
                { id: 'rapport', document: 'Rapport', url, passage: 'Page 4' },
                { id: 'annexe', document: 'Annexe', url, passage: 'Page 8' },
              ],
              chiffres: [
                {
                  libelle: 'Montant',
                  valeur: '3000',
                  valeurCitable: '3 000 euros',
                  sourceId: 'rapport',
                  urlSource: url,
                  repereSource: 'Page 4',
                },
                {
                  libelle: 'Total annuel',
                  valeur: '3200',
                  sourceId: 'annexe',
                  etatPreuve: 'source_non_attribuee',
                },
                {
                  libelle: 'Enveloppe',
                  valeur: '3250',
                  sourceId: 'rapport',
                  etatPreuve: 'repere_ambigu',
                },
              ],
              passagesComplementaires: [
                {
                  nature: 'citation-originale',
                  texte: 'Une convention doit être signée.',
                  source: { document: 'Annexe', url, passage: 'Page 8' },
                },
              ],
            },
          ],
        },
      },
    }),
  );
  await page.goto('/demander/');
  const query = page.getByRole('searchbox');
  await query.fill('Quels montants sont documentés dans le rapport ?');
  await query.press('Enter');
  const panel = page.locator('#answer-panel');
  const proof = panel.getByRole('button', { name: 'Voir la source : Montant' });
  await proof.press('Enter');
  const citedPassage = panel.locator('#answer-source-0-1');
  await expect(citedPassage).toBeFocused();
  await expect(citedPassage).toContainText('Page 4');
  await expect(
    panel.getByText('Source précise non attribuée', { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText('Repère dans la source ambigu', { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByRole('button', { name: /^Voir la source :/ }),
  ).toHaveCount(1);

  const excerpt = panel.getByText('Une convention doit être signée.');
  await expect(excerpt).toBeHidden();
  await panel
    .getByText('Passages complémentaires', { exact: true })
    .press('Enter');
  await expect(excerpt).toBeVisible();
  await expect(
    panel.locator('.answer-passage').getByRole('link', { name: /Annexe/ }),
  ).toHaveAttribute('href', url);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test('le texte d’une pièce reste du texte et ses pistes restent distinctes des preuves', async ({
  page,
}) => {
  const quote = '<em>Le document demande une présentation en violet.</em>';
  await page.route('**/api/v1/reponse', async (route) => {
    await route.fulfill({
      json: {
        donnees: {
          etat: 'sans-resultat',
          explication: quote,
          resultats: [],
          pistes: [
            {
              libelle: 'Consulter la pièce',
              url: 'https://polradar.fr/sources/',
            },
          ],
        },
      },
    });
  });
  await page.goto('/recherche/');
  await page.getByRole('searchbox').fill('Question sur la source témoin');
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const answer = page.locator('#answer-panel');
  await expect(answer.getByText(quote, { exact: true })).toBeVisible();
  await expect(answer.locator('em')).toHaveCount(0);
  await expect(
    answer.getByRole('link', { name: 'Consulter la pièce' }),
  ).toBeVisible();
});

test('la date et le texte de la fiche se distinguent de la consultation de sa source', async ({
  page,
}) => {
  const url = 'https://polradar.fr/mesures/philippe-retraites-1/#version-3';
  const sentence =
    'Porter progressivement l’âge de départ à 65 ans et la durée de cotisation à 45 ans.';
  const remainder = 'Progression annoncée sur moins de dix ans.';
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'partiel',
          intention: 'proposition',
          motif: 'age_legal_non_etabli',
          resultats: [
            {
              id: 'philippe-retraites-1',
              titre: 'Retraite à 65 ans et 45 annuités',
              url,
              versionId: 'philippe-retraites-1-v3',
              date: '2026-11-17',
              typeDate: 'consultation',
              passageIndexe: {
                nature: 'texte-editorial',
                texte: sentence,
                source: { document: 'Fiche Polradar', url },
              },
              resume: sentence + ' ' + remainder,
              sources: [
                {
                  id: 'pension',
                  document: 'Source de la proposition',
                  url,
                  consultation: '2026-11-26',
                },
              ],
            },
          ],
        },
      },
    }),
  );
  await page.goto('/recherche/');
  await page
    .getByRole('searchbox')
    .fill(
      'Quel âge légal et quelle durée de cotisation propose Édouard Philippe ?',
    );
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const panel = page.locator('#answer-panel');
  await expect(panel).toContainText('Fiche vérifiée le 17 novembre 2026');
  await expect(panel).toContainText('Consulté le 26 novembre 2026');
  await expect(panel.getByText(sentence)).toHaveCount(1);
  await expect(panel.getByText(remainder, { exact: true })).toBeVisible();
});

test('la suite filtrée du scrutin est accessible au clavier avant la liste', async ({
  page,
}) => {
  const url = '/votes/recherche/#debut=2026-12-14&fin=2026-12-14&query=censure';
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        donnees: {
          etat: 'partiel',
          intention: 'scrutin',
          motif: 'liste_bornee',
          couverture: { total: 4, limite: 1, url },
          liens: [
            { libelle: 'Voir les scrutins de censure de cette séance', url },
          ],
          resultats: [
            {
              id: 'an17-10421',
              titre: 'Motion de censure',
              statut: 'scrutin',
              date: '2026-12-14',
              typeDate: 'scrutin',
              chiffres: [
                { libelle: 'Voix pour', valeur: '130', periode: '2026-12-14' },
                {
                  libelle: 'Seuil requis',
                  valeur: '288',
                  periode: 'Séance publique',
                },
              ],
            },
          ],
        },
      },
    }),
  );
  await page.goto('/recherche/');
  await page
    .getByRole('searchbox')
    .fill('Résultats des motions de censure du 14 décembre 2026');
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  const panel = page.locator('#answer-panel');
  await expect(panel).toContainText('Scrutin du 14 décembre 2026');
  await expect(panel).not.toContainText('2026-12-14');
  await expect(panel).toContainText('Séance publique');
  const link = panel
    .locator('header')
    .getByRole('link', { name: /Voir les scrutins/ });
  await expect(link).toHaveAttribute('href', url);
  await link.press('Enter');
  await expect(page).toHaveURL((u) => u.pathname + u.hash === url);
});
