import { test, expect } from '@playwright/test';

test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 840 } });

test('les huit situations sont navigables sur mobile et relient les textes et versions exactes', async ({
  page,
}) => {
  await page.goto('/numerique/');
  const entry = page.getByRole('navigation', {
    name: 'Droit en vigueur et propositions',
  });
  await entry.getByRole('link', { name: 'Chiffrement' }).click();
  await expect(page).toHaveURL(/\/numerique\/ce-qui-changerait\/$/);
  await expect(
    page.getByRole('heading', { name: 'Droit en vigueur' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'LCEN, art. 30 I' }),
  ).toBeVisible();
  const count = await page.locator('.law-change').count();
  await expect(page.locator('.law-lane-changes > header > span')).toHaveText(
    `${count} proposition${count === 1 ? '' : 's'}`,
  );
  await expect(page.locator('.law-change .law-byline span').first()).toHaveText(
    'Les Écologistes',
  );
  await expect(
    page.getByRole('link', { name: 'Fiche datée' }).first(),
  ).toHaveAttribute(
    'href',
    '/mesures/tondelier-institutions-outils-chiffres/#version-1',
  );

  await page
    .getByRole('navigation', { name: 'Accès aux deux volets' })
    .getByRole('link', { name: 'Changements proposés' })
    .click();
  await expect(page).toHaveURL(/#law-next$/);
  await expect(
    page.getByRole('heading', { name: 'Changements proposés' }),
  ).toBeInViewport();

  await page.getByRole('link', { name: 'Réquisitions', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Parcours parlementaire' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Positions sur le texte débattu' }),
  ).toBeVisible();
  await expect(
    page.locator('.law-change').filter({ hasText: 'Les Écologistes' }),
  ).toHaveCount(1);
  await expect(
    page.getByRole('link', { name: 'Voir le graphique du scrutin' }),
  ).toHaveAttribute(
    'href',
    '/numerique/comparer/chiffrement/#encryption-vote-title',
  );
  await page
    .getByRole('navigation', { name: 'Thèmes du comparatif juridique' })
    .getByRole('link', { name: 'Données personnelles' })
    .click();
  await expect(page.getByRole('link', { name: 'RGPD, art. 20' })).toBeVisible();

  const tabs = page.getByRole('navigation', {
    name: 'Situations · Données personnelles',
  });
  for (const [name, reference] of [
    ['Portabilité', 'DMA, art. 6 § 9'],
    ['Publicité ciblée', 'DSA, art. 19 et 26 § 3'],
    ['Courtiers en données', 'RGPD, art. 6 et 14'],
    ['Décisions automatisées', 'Loi Informatique et Libertés, art. 47'],
    ['Identité numérique', 'eIDAS, art. 5 bis § 1 et 15'],
    ['Cloud de l’État', 'Décret n° 2026-272'],
  ]) {
    await tabs.getByRole('link', { name, exact: true }).click();
    await expect(tabs.getByRole('link', { name, exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(
      page.getByRole('link', { name: reference, exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute('href');
    expect(canonical).toBe(
      'https://polradar.fr' + new URL(page.url()).pathname,
    );
  }
});

test('le comparatif expose les six situations ajoutées et le calendrier de transposition', async ({
  page,
}) => {
  const root = '/numerique/ce-qui-changerait/';
  const views = [
    ['cybersecurite/', 'Opérateurs essentiels'],
    ['cybersecurite/signalement/', 'Signaler un incident'],
    ['cybersecurite/aide-locale/', 'Communes et PME'],
    ['souverainete/', 'Logiciels publics'],
    ['souverainete/donnees-de-sante/', 'Données de santé'],
    ['souverainete/centres-de-calcul/', 'Centres de données'],
  ];
  for (const [path, label] of views) {
    const response = await page.goto(root + path);
    expect(response?.ok()).toBe(true);
    await expect(page.locator('.law-cases [aria-current]')).toHaveText(label);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  await page.goto(root + 'cybersecurite/');
  await expect(page.locator('.law-stages time')).toHaveCount(5);
  await expect(page.locator('.law-stages time').last()).toHaveAttribute(
    'datetime',
    '2026-12-15',
  );
  await expect(page.locator('.law-lane-current')).not.toContainText('NIS 2');
  await expect(page.locator('.law-parliament')).toContainText(
    '17 octobre 2024',
  );
});

test('le statut des votes et les liens vers le dossier restent accessibles sans script dans les deux langues', async ({
  page,
}) => {
  for (const en of [false, true]) {
    const route = en ? '/en/digital/law/' : '/numerique/ce-qui-changerait/';
    const article =
      (en ? '/en/explainers/' : '/dossiers/') + 'nis2-vote-assemblee-senat/';
    for (const slug of [
      'acces-communications/',
      'cybersecurite/',
      'cybersecurite/signalement/',
    ]) {
      await page.goto(route + slug);
      const block = page.locator('.law-parliament');
      await expect(block.locator('.law-byline time')).toHaveAttribute(
        'datetime',
        '2026-12-15',
      );
      await expect(block.locator('a[href="' + article + '"]')).toBeVisible();
      if (slug === 'acces-communications/')
        await expect(block).toContainText(
          en ? '69 votes to 37' : '69 voix contre 37',
        );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
  }
});

test('une mesure mène au texte en vigueur et à la version comparée au clavier', async ({
  page,
}) => {
  const measure = '/mesures/tondelier-institutions-outils-chiffres/';
  const section = '#preuve-comparaison-droit';
  const exact =
    '#parcours-outils-chiffres-tondelier-institutions-outils-chiffres-v1';
  await page.goto(measure);
  const local = page.getByRole('navigation', {
    name: 'Accès dans cette fiche',
  });
  await local.getByRole('link', { name: 'Parcours juridique' }).press('Enter');
  await expect(page).toHaveURL(new RegExp(measure + section + '$'));
  const proof = page.locator(section);
  await expect(proof).toBeFocused();
  await expect(proof.locator('.legal-steps h5')).toHaveText([
    'Proposition sourcée',
    'Droit applicable',
    'Mise en œuvre',
  ]);
  await expect(
    proof.getByRole('link', { name: 'Version 1 de la fiche' }),
  ).toHaveAttribute('href', measure + '#version-1');
  await expect(proof.locator('time')).toHaveAttribute('datetime', '2026-11-23');
  await expect(
    proof.getByRole('link', { name: /LCEN, art. 30 I/ }),
  ).toHaveAttribute(
    'href',
    'https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000006421577/',
  );
  await expect(proof).toContainText(
    'Étapes institutionnelles et date d’effet à établir.',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  await proof
    .getByRole('link', { name: 'Lire les règles applicables' })
    .press('Enter');
  await expect(page).toHaveURL(/\/numerique\/ce-qui-changerait\/#law-current$/);
  await expect(
    page.getByRole('heading', { name: 'Droit en vigueur' }),
  ).toBeVisible();
  const proposal = page.locator('.law-change').filter({
    has: page.getByRole('heading', {
      name: 'Soutenir les outils libres et chiffrés',
    }),
  });
  await proposal
    .getByRole('link', { name: 'Parcours juridique' })
    .press('Enter');
  await expect(page).toHaveURL(new RegExp(measure + exact + '$'));
  await expect(page.locator(exact)).toBeFocused();

  await page.goto('/mesures/melenchon-travail-1/');
  await expect(
    local.getByRole('link', { name: 'Parcours juridique' }),
  ).toHaveCount(0);
});

test('la navigation au clavier relie les volets côte à côte ou empilés dans les deux éditions', async ({
  page,
}) => {
  for (const [route, menuName, changes, topics] of [
    [
      '/numerique/ce-qui-changerait/',
      'Accès aux deux volets',
      'Changements proposés',
      'Autres situations',
    ],
    [
      '/en/digital/law/',
      'Jump to a section',
      'Proposed changes',
      'Other topics',
    ],
  ]) {
    for (const width of [320, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      const current = page.locator('.law-lane-current');
      const proposals = page.locator('.law-lane-changes');
      const currentBox = (await current.boundingBox())!;
      const proposalsBox = (await proposals.boundingBox())!;
      if (width === 320) {
        expect(proposalsBox.y).toBeGreaterThan(
          currentBox.y + currentBox.height,
        );
      } else {
        expect(proposalsBox.x).toBeGreaterThan(currentBox.x + currentBox.width);
        expect(proposalsBox.y).toBe(currentBox.y);
      }
      const nav = page.getByRole('navigation', { name: menuName });
      await nav
        .getByRole('link', { name: changes, exact: true })
        .press('Enter');
      const next = page.locator('#law-next');
      await expect(next).toBeFocused();
      await expect(next).toBeInViewport();
      await nav.getByRole('link', { name: topics, exact: true }).press('Enter');
      await expect(page.locator('#autres-situations')).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
  }
});
