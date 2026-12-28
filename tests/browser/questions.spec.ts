import { testOrigin } from './origin';
import { expect, test } from '@playwright/test';
import comptes from '../../src/data/comptes-presidentielle-2022.json' with { type: 'json' };
import candidateRows from '../../src/data/candidates.json' with { type: 'json' };

const candidates = candidateRows.filter((candidate) => !candidate.withdrawnOn);
const csgCandidates = [
  'attal',
  'glucksmann',
  'lisnard',
  'melenchon',
  'polony',
  'retailleau',
  'roussel',
  'saforcada',
  'samis',
  'tondelier',
  'villepin',
  'zemmour',
].filter((id) => candidates.some((candidate) => candidate.id === id));
const csgDossiers = csgCandidates.length;

test('le repère de couverture mène aux dossiers examinés au clavier à 320 × 568', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    await page.goto('/questions/sante-installation-medecins/');
    const header = page.locator('.q-dossier-heading');
    const coverage = header.getByRole('link', {
      name: /avec une réponse sourcée sur .* candidats suivis/,
    });
    await expect(header.getByRole('heading', { level: 1 })).toBeInViewport();
    await expect(coverage).toBeInViewport();
    await expect(coverage.locator('.q-dossier-ratio')).toHaveText(
      new RegExp('^\\s*\\d+\\s*/\\s*' + candidates.length + '\\s*$'),
    );
    await expect(page.locator('a[href="#couverture"]')).toHaveCount(1);
    await coverage.press('Enter');
    await expect(page).toHaveURL(/#couverture$/);
    await expect(page.locator('#couverture')).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  } finally {
    await page.close();
  }
});

test('les raccourcis territoriaux atteignent la carte, la recherche ou les réponses au clavier à 320 × 568', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    const page = await context.newPage();
    for (const [id, links] of [
      [
        'sante-installation-medecins',
        [
          ['Chercher ma commune', 'donnees-communales'],
          ['Carte des soins', 'carte-soins'],
          ['Réponses des candidats', 'reponses'],
        ],
      ],
      [
        'logement-obligations-parc-social',
        [
          ['Chercher ma commune', 'donnees-communales'],
          ['Réponses des candidats', 'reponses'],
        ],
      ],
    ] as const) {
      await page.goto(new URL('/questions/' + id + '/', baseURL).href);
      const nav = page.getByRole('navigation', { name: 'Dans ce dossier' });
      await expect(nav.getByRole('link')).toHaveCount(links.length);
      for (const [label, target] of links) {
        const link = nav.getByRole('link', { name: label, exact: true });
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        await link.focus();
        await link.press('Enter');
        await expect(page).toHaveURL(new RegExp('#' + target + '$'));
        await expect(page.locator('#' + target)).toBeFocused();
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
    }
  } finally {
    await context.close();
  }
});

test('le choix du candidat mène à sa réponse au clavier et sans JavaScript sur petit écran', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    const page = await context.newPage();
    await page.goto(
      new URL('/questions/sante-installation-medecins/', baseURL).href,
    );
    const index = page.locator('#choisir-candidat');
    const choices = page.getByRole('navigation', {
      name: 'Candidats dans cette question',
    });
    await expect(choices).toBeHidden();
    const shortcut = page
      .getByRole('navigation', { name: 'Dans ce dossier' })
      .getByRole('link', { name: 'Réponses des candidats' });
    await shortcut.focus();
    await shortcut.press('Enter');
    await expect(page.locator('#reponses')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(index).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(choices).toBeVisible();
    expect(
      await choices
        .getByRole('link')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href'))),
    ).toEqual(
      await page
        .locator('#reponses > .q-answers > article.q-answer')
        .evaluateAll((answers) => answers.map((answer) => '#' + answer.id)),
    );
    const candidate = choices.getByRole('link', { name: 'David Lisnard' });
    expect((await candidate.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await candidate.focus();
    await candidate.press('Enter');
    await expect(page).toHaveURL(/#candidat-lisnard$/);
    const answer = page.locator('#candidat-lisnard');
    await expect(answer).toContainText(
      'Maintenir la liberté d’installation des médecins',
    );
    await expect(answer).toBeFocused();
    await expect(answer).toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    const back = answer.getByRole('link', {
      name: 'Choisir un autre candidat',
      exact: true,
    });
    await back.focus();
    await back.press('Enter');
    await expect(page).toHaveURL(/#choisir-candidat$/);
    await expect(index).toBeFocused();
    await expect(choices).toBeVisible();

    await page.goto(new URL('/questions/numerique-courtiers/', baseURL).href);
    await expect(page.locator('#candidat-glucksmann')).toContainText(
      'Interdire la vente des données personnelles',
    );
    await page.goto(
      new URL('/questions/numerique-reversibilite-cloud/', baseURL).href,
    );
    await expect(
      page.locator('#reponses > .q-answers > article.q-answer'),
    ).toHaveCount(1);
    await expect(index).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('la recherche CSG, les documents examinés et les absences sont distincts', async ({
  page,
}) => {
  await page.goto('/questions/');
  const search = page.getByRole('searchbox'),
    person = page.getByRole('combobox', { name: 'Candidat', exact: true });
  await expect(person).toHaveValue('');
  await search.fill('suppression de la CSG');
  await expect(page.locator('.q-topic li:visible')).toHaveCount(1);
  await expect(page).toHaveURL(/#q=suppression/);
  const matrix = page.locator('#q-matrix');
  await matrix.locator('summary').click();
  await expect(matrix.locator('tbody tr')).toHaveCount(10);
  await expect(
    matrix.getByRole('row', { name: /Gabriel Attal/ }),
  ).toContainText('Proposition');
  await person.selectOption('egger');
  await expect(matrix.getByRole('row', { name: /Clara Egger/ })).toContainText(
    'Document examiné',
  );
  await person.selectOption('');
  await matrix.getByRole('button', { name: 'Candidats suivants' }).click();
  await expect(matrix.locator('#q-p-span')).toContainText('11 à 20');
  await person.selectOption('attal');
  await expect(matrix.locator('tbody tr')).toHaveCount(1);
  const go = page.locator('.q-topic li:visible a');
  await go.focus();
  await go.press('Enter');
  await expect(page).toHaveURL(
    /\/questions\/fiscalite-csg-salaires\/#candidat-attal$/,
  );
  const answers = page.locator('#reponses > .q-answers > article.q-answer');
  await expect(answers).toHaveCount(csgDossiers);
  expect(
    await answers.evaluateAll((rows) => rows.map((row) => row.id).sort()),
  ).toEqual(csgCandidates.map((id) => 'candidat-' + id).sort());
  await expect(page.locator('#candidat-polony')).toContainText(
    /250\s*€.*4\s*500\s*€/,
  );
  await expect(page.locator('#candidat-roussel')).toContainText(
    'Remplacer progressivement la CSG par des cotisations sociales',
  );
  await expect(page.locator('#candidat-lisnard')).toContainText('6,6 %');
  await expect(page.locator('#candidat-retailleau')).toContainText(
    'Maintenir la CSG et la CRDS',
  );
  await expect(page.locator('#candidat-tondelier')).toHaveCount(0);
  await expect(page.locator('#candidat-bouamrane')).toHaveCount(0);
  await expect(page.locator('#candidat-melenchon')).toContainText(
    'Fusionner les cotisations sociales et la CSG',
  );
  await expect(page.locator('#candidat-villepin')).toContainText(
    'cotisations sociales vers la CSG',
  );
  const attal = page.locator('#candidat-attal');
  await expect(attal).toContainText(
    'Droit au brut, supprimer la CSG sur les 3 000 premiers euros bruts du salaire',
  );
  await expect(attal).toContainText('270 €');
  await attal.locator('summary').click();
  await expect(
    attal.getByRole('link', { name: /Le droit au brut/ }).first(),
  ).toHaveAttribute(
    'href',
    'https://attalpresident.fr/programme/mesures/droit-au-brut',
  );
  await expect(
    attal.getByRole('link', { name: /LCI/ }).first(),
  ).toHaveAttribute('href', /tf1info.fr/);
  await expect(page.locator('#revue-egger')).toContainText('28 pages');
  await expect(page.locator('#couverture details')).toContainText(
    `${candidates.length - csgDossiers} candidats sans fiche`,
  );
});

test('les filtres se relisent dans le lien et la matrice reste lisible à 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/questions/#theme=numerique&candidat=attal&etat=manquantes');
  await expect(
    page.getByRole('combobox', { name: 'Couverture', exact: true }),
  ).toHaveValue('manquantes');
  await expect(page.locator('.q-topic li:visible').first()).toContainText(
    'Sans fiche reliée',
  );
  await page.getByRole('button', { name: 'Effacer' }).click();
  await expect(
    page.getByRole('combobox', { name: 'Candidat', exact: true }),
  ).toHaveValue('');
  await page.locator('#q-matrix summary').click();
  await page.getByRole('button', { name: 'Questions suivantes' }).click();
  await expect(page.locator('#q-m-span')).toContainText('3 à 4');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.goto('/questions/#q=choseintrouvable');
  await expect(page.locator('#q-empty')).toBeVisible();
  await expect(page.locator('#q-matrix')).toBeHidden();
});
test('les positions agricoles gardent leur auteur et leur périmètre', async ({
  page,
}) => {
  await page.goto('/questions/agriculture-elevages/');
  await expect(page.locator('#candidat-lassalle')).toContainText(
    'exploitations à taille humaine',
  );
  const markovic = page.locator('#candidat-markovic');
  await expect(
    markovic.getByRole('link', {
      name: 'Financer la reconversion des éleveurs qui quittent l’élevage intensif',
    }),
  ).toBeVisible();
  await expect(
    markovic.getByText('Campagne 2027 · Déclaration publique', { exact: true }),
  ).toBeVisible();
  await expect(
    markovic
      .locator('.q-byline')
      .filter({ hasText: 'Projet de parti · Parti animaliste' })
      .first(),
  ).toBeVisible();
  await expect(
    markovic
      .locator('.q-complement')
      .filter({ hasText: 'du transport des animaux' }),
  ).toBeVisible();
  await page.goto('/questions/europe-accord-mercosur/');
  const tradePosition = page.locator('#candidat-markovic');
  await expect(
    tradePosition.getByRole('link', {
      name: 'Demander au Parlement européen de rejeter le traité UE-Mercosur',
    }),
  ).toBeVisible();
  await expect(tradePosition.locator('.q-byline')).toHaveText(
    'Projet de parti · Parti animaliste',
  );
  await page.goto('/questions/agriculture-ogm/');
  await expect(page.locator('#candidat-durif')).toContainText(
    'ne détaille pas les usages concernés',
  );
  await expect(page.locator('#candidat-melenchon')).toContainText(
    'nouvelles techniques génomiques',
  );
});
test('les comparatifs agricoles distinguent les auteurs et donnent accès aux chiffres sur mobile', async ({
  browser,
}) => {
  const context = await browser.newContext({
    baseURL: testOrigin,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 700 },
  });
  try {
    const page = await context.newPage();
    for (const example of [
      {
        question: 'agriculture-remuneration-contrats',
        dossier: 'revenu-agricole-prix-contrats',
        values: ['+4,9 %', '+10,5 %'],
      },
      {
        question: 'agriculture-cantines',
        dossier: 'cantines-achats-menus-prix',
        values: ['31,10 €', '12,10 €'],
      },
    ]) {
      await page.goto('/questions/' + example.question + '/');
      const bylines = page.locator('#candidat-glucksmann .q-byline');
      await expect(
        bylines.filter({ hasText: 'Parti socialiste' }).first(),
      ).toBeVisible();
      await expect(
        bylines.filter({ hasText: 'Place publique' }).first(),
      ).toBeVisible();
      await page
        .locator('.q-related a[href="/dossiers/' + example.dossier + '/"]')
        .click();
      const figure = page.locator('figure.dossier-chart');
      await expect(figure.getByRole('img')).toHaveAccessibleName(/.+/);
      await expect(figure.locator('.chart-value')).toHaveText(example.values);
      await page.waitForLoadState('load');
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(320);
    }
  } finally {
    await context.close();
  }
});
test('les thèmes et les sources des questions sont consultables sans JavaScript', async ({
  browser,
}) => {
  const ctx = await browser.newContext({ javaScriptEnabled: false });
  const page = await ctx.newPage();
  try {
    await page.goto(`${testOrigin}/questions/`);
    await page.locator('[data-theme="fiscalite"] summary').click();
    await page
      .getByRole('link', { name: /Faut-il baisser ou supprimer la CSG/ })
      .click();
    await expect(page.locator('#couverture')).toContainText(
      `${candidates.length - csgDossiers} candidats sans fiche`,
    );
  } finally {
    await ctx.close();
  }
});
test('les comptes définitifs de 2022 concordent à l’euro avec le tableau de la CNCCFP et le CSV', async ({
  page,
  request,
}) => {
  await page.goto('/argent-des-campagnes/');
  await expect(page.locator('.account-directory article')).toHaveCount(12);
  expect(
    ['depensesDeclarees', 'depensesRetenues', 'remboursement'].map((k) =>
      comptes.reduce((total, c) => total + c[k as 'remboursement'], 0),
    ),
  ).toEqual([83487411, 81085886, 42192172]);
  const file = await request.get('/api/comptes-presidentielle-2022-csv.txt');
  expect(file.ok()).toBeTruthy();
  const rows = (await file.text()).trim().split(/\r?\n/).slice(1);
  expect(rows.map((line) => line.split(';').slice(0, 5))).toEqual(
    comptes.map((c) => [
      '2022',
      c.candidat,
      ...[c.depensesDeclarees, c.depensesRetenues, c.remboursement].map(String),
    ]),
  );
  expect(rows.every((line) => line.endsWith('.pdf#page=35'))).toBeTruthy();
});
