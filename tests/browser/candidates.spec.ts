import { testOrigin } from './origin';
import candidateRows from '../../src/data/candidates.json' with { type: 'json' };
import { pageSize } from '../../src/lib/pagination';
import { test, expect } from '@playwright/test';
import portraits from '../../src/data/portraits.json' with { type: 'json' };
import reviewed from '../../src/data/portraits-reviewed.json' with { type: 'json' };
import { portraitLinks } from '../../src/lib/portrait-links.mjs';
import { createHash } from 'node:crypto';
import positions from '../../src/data/divergence-positions.json' with { type: 'json' };
import sources from '../../src/data/sources.json' with { type: 'json' };
import measures from '../../src/data/measures.json' with { type: 'json' };

const active = candidateRows.filter((c) => !c.withdrawnOn);

test('les parcours publics et les passages source restent lisibles sans JavaScript', async ({
  browser,
  request,
}) => {
  const search = await request.get('/api/recherche.json');
  const index = (await search.json()) as { id: string; summary?: string }[];
  for (const candidate of candidateRows) {
    expect(candidate.biography.length, candidate.id).toBeGreaterThan(0);
    expect(
      index.find((row) => row.id === 'candidat-' + candidate.id)?.summary,
    ).toBe(candidate.biography[0].text);
  }
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 568 },
  });
  try {
    const page = await context.newPage();
    for (const id of ['riner', 'markovic', 'ruffin', 'bouamrane']) {
      const candidate = candidateRows.find((candidate) => candidate.id === id)!;
      await page.goto(`${testOrigin}/candidats/${id}/#parcours`);
      const section = page.getByRole('region', { name: 'Parcours' });
      await expect(section).toBeVisible();
      const citations = section.getByRole('link');
      await expect(citations).toHaveCount(candidate.biography.length);
      for (const [i, fact] of candidate.biography.entries()) {
        const source = sources.find(
          (source) => source.id === fact.reference.sourceId,
        )!;
        await expect(
          section.getByText(fact.text, { exact: true }),
        ).toBeVisible();
        await expect(
          section.getByText(fact.reference.locator, { exact: true }),
        ).toBeVisible();
        await expect(citations.nth(i)).toHaveAttribute('href', source.url);
      }
      expect(
        await page.locator('html').evaluate((node) => node.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
  } finally {
    await context.close();
  }
});

test('la galerie conserve toutes les candidatures et explore les fiches par thème', async ({
  page,
}) => {
  await page.goto('/candidats/');
  await expect(page.locator('.candidate-gallery .person')).toHaveCount(
    active.length,
  );
  await expect(page.locator('.candidate-gallery img')).toHaveCount(
    portraits.filter((p) => active.some((c) => c.id === p.candidate)).length,
  );
  await page.locator('[data-candidate-theme]').selectOption('retraites');
  await expect(page).toHaveURL(/#theme=retraites/);
  await expect(page.locator('.person:visible')).toHaveCount(pageSize);
  await expect(page.locator('[data-candidate-status]')).toContainText(
    String(active.length) + ' candidatures',
  );
  const retirementCount = measures.filter(
    (row) =>
      row.candidate === 'kazib' &&
      row.theme === 'retraites' &&
      row.scope !== 'archive',
  ).length;
  expect(retirementCount).toBeGreaterThan(0);
  await expect(
    page.locator('.person[data-search^="Anasse"] [data-person-count]'),
  ).toHaveText(
    `${retirementCount} fiche${retirementCount === 1 ? '' : 's'} sur ce thème`,
  );
  await expect(
    page.locator('.person[data-search^="Anasse"] a'),
  ).toHaveAttribute('href', '/candidats/kazib/#theme-retraites');
  await page.locator('[data-candidate-query]').fill('Edouard Philippe');
  await expect(page.locator('.person:visible')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('[data-candidate-query]')).toHaveValue(
    'Edouard Philippe',
  );
  await expect(page.locator('[data-candidate-theme]')).toHaveValue('retraites');
  await page.locator('[data-candidate-query]').fill('aucunresultatpossible');
  await expect(page.locator('[data-candidate-status]')).toContainText(
    '0 candidature',
  );
});

test('les portraits, crédits et fiches restent disponibles sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/candidats/');
  await expect(page.locator('.person')).toHaveCount(active.length);
  await expect(page.locator('[data-candidate-controls]')).toBeHidden();
  await page.goto('/candidats/philippe/');
  await expect(page.locator('.candidate-hero img')).toBeVisible();
  await expect(page.locator('#theme-retraites')).toBeVisible();
  await page.goto('/credits-photos/#philippe');
  await expect(page.locator('#philippe')).toContainText('Jacques Paquier');
  await expect(page.locator('#philippe')).toContainText('CC BY 2.0');
  await page.goto('/candidats/mathieu/');
  await expect(page.locator('.candidate-hero img')).toBeVisible();
  const original = await page
    .locator('.candidate-hero img')
    .getAttribute('src');
  const response = await page.request.get(original!);
  expect(response.ok()).toBeTruthy();
  expect(
    createHash('sha256')
      .update(await response.body())
      .digest('hex'),
  ).toBe(
    reviewed.portraits.find((photo) => photo.candidate === 'mathieu')!
      .imageSha256,
  );
  await page.goto('/credits-photos/#mathieu');
  await expect(page.locator('#mathieu')).toContainText('Delphine Herbin');
  await expect(page.locator('#mathieu')).toContainText(
    'Autorisation de campagne',
  );
  await expect(page.locator('#mathieu')).toContainText(
    'toute autre modification est interdite',
  );
  await page.goto('/credits-photos/#glucksmann');
  await expect(page.locator('#glucksmann')).toContainText(
    'Union européenne 2024',
  );
  await expect(page.locator('#glucksmann')).not.toContainText('Xsolba');
  await context.close();
});

test('les portraits revus sont chargés localement et crédités sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/candidats/');
    const gallery = page.locator('.candidate-gallery');
    const reviewedPortraits = [
      'alric',
      'baramoto',
      'barthassarady',
      'biaut',
      'brant',
      'cheve',
      'dupuy',
      'durif',
      'henin',
      'petit',
      'tranchant',
      'zieba',
    ];
    for (const id of reviewedPortraits) {
      const candidate = active.find((row) => row.id === id)!;
      const card = gallery.locator('.person').filter({
        has: page.getByRole('heading', { name: candidate.name, exact: true }),
      });
      const photo = card.locator('img');
      await expect(photo).toHaveAttribute(
        'src',
        new RegExp(`^/_astro/${id}\\.`),
      );
      await photo.scrollIntoViewIfNeeded();
      await expect
        .poll(() =>
          photo.evaluate((img) => (img as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThan(0);
    }
    expect(
      await page.locator('html').evaluate((node) => node.scrollWidth),
    ).toBeLessThanOrEqual(360);

    const raeymaekers = gallery.locator('.person').filter({
      has: page.getByRole('heading', {
        name: 'Guido Raeymaekers',
        exact: true,
      }),
    });
    await expect(raeymaekers.locator('img')).toBeVisible();
    await page.goto('/candidats/alric/');
    await expect(page.locator('.profile-portrait img')).toBeVisible();
    await page.getByRole('link', { name: /Photo.*crédits/ }).click();
    for (const id of reviewedPortraits) {
      const credit = page.locator('#' + id);
      await expect(
        credit.getByRole('link', { name: /Source du portrait/ }),
      ).toHaveAttribute('href', portraitLinks[id]!.url);
    }
    await expect(
      page.locator('#cheve').getByRole('link', { name: /Source du portrait/ }),
    ).toHaveAttribute('href', 'https://joelcheve.fr/');
    await expect(page.locator('#durif')).toContainText('Éric Cabanis / AFP');

    await page.goto('/candidats/raeymaekers/');
    const photo = page.locator('.profile-portrait img');
    await expect(photo).toBeVisible();
    await expect
      .poll(() =>
        photo.evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    await page.getByRole('link', { name: /Photo 2026.*crédits/ }).click();
    const credit = page.locator('#raeymaekers');
    await expect(credit).toContainText('Guido Raeymaekers');
    await expect(credit.getByRole('link', { name: /CC0/ })).toHaveAttribute(
      'href',
      'https://creativecommons.org/publicdomain/zero/1.0/',
    );
    await expect(
      credit.getByRole('link', { name: /Source du portrait/ }),
    ).toHaveAttribute(
      'href',
      'https://commons.wikimedia.org/wiki/File:Guido_RAEYMAEKERS.png',
    );
  } finally {
    await context.close();
  }
});

test('le filtre de statut et la preuve de candidature préservent les retraits', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/candidats/');
  const cards = page.locator('.candidate-gallery .person');
  const hrefs = await cards
    .locator('[data-person-link]')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  expect(hrefs).toEqual(
    [...active]
      .sort((a, b) => a.id.localeCompare(b.id, 'fr'))
      .map(({ id }) => `/candidats/${id}/`),
  );

  await page.locator('.registry-extra summary').press('Enter');
  const status = page.getByLabel('Statut de la candidature');
  await status.selectOption('Candidature retirée');
  await expect(page.locator('.candidate-gallery .person:visible')).toHaveCount(
    0,
  );
  const entry = page.getByRole('region', { name: 'Candidatures retirées' });
  const query = page.getByRole('searchbox', {
    name: 'Nom ou formation politique',
  });
  await query.fill('Bouamrane');
  await expect(entry.getByRole('link')).toHaveCount(1);
  await page.reload();
  await expect(status).toHaveValue('Candidature retirée');
  await expect(query).toHaveValue('Bouamrane');
  await entry.getByRole('link', { name: 'Karim Bouamrane' }).click();
  const person = candidateRows.find(({ id }) => id === 'bouamrane')!;
  const source = sources.find(({ id }) => id === person.statusSource)!;
  await expect(
    page.getByRole('link', { name: 'Source du statut', exact: true }),
  ).toHaveAttribute('href', source.url);
  await expect(page.locator('.profile-status')).toHaveText(
    'Candidature retirée',
  );
  const trail = page.getByRole('navigation', { name: 'Fil d’Ariane' });
  await expect(trail.getByRole('link', { name: 'Accueil' })).toHaveAttribute(
    'href',
    '/',
  );
  const sections = page.locator('.profile-sections');
  await expect(sections).toHaveJSProperty('open', false);
  await sections.locator('summary').press('Enter');
  await expect(sections.getByRole('navigation')).toBeVisible();
  const programme = page
    .getByRole('navigation', { name: 'Propositions et sources' })
    .getByRole('link', { name: 'Propositions' });
  await expect(programme).toBeVisible();
  await expect(programme).toHaveAttribute('href', '#mesures-du-candidat');
  await programme.press('Enter');
  await expect(page).toHaveURL(/#mesures-du-candidat$/);
  await expect(page.locator('#mesures-du-candidat')).toBeInViewport();
});

test('la carte distingue les conditions et conserve les chiffres lors des changements d’axe', async ({
  page,
}) => {
  await page.goto('/divergences/#retraites-age-depart');
  const age = page.locator('#retraites-age-depart');
  await expect(age).toBeVisible();
  await expect(age.locator('[data-divergence-point]')).toHaveCount(8);
  await expect(age.locator('[data-candidate="brant"]')).toHaveAttribute(
    'data-value',
    '64',
  );
  await expect(age).toContainText('62 ans et 9 mois');
  await expect(age).toContainText(
    'Za Charia propose 60 ans. France 2057 retient un âge légal de 64 ans',
  );
  await expect(age.locator('[data-candidate="kazib"]')).toHaveAttribute(
    'data-value',
    '60',
  );
  await expect(age).toContainText('55 ans pour les métiers pénibles');
  const topics = page.getByRole('combobox', { name: 'Sujet à comparer' });
  await topics.selectOption('retraites-annuites');
  await expect(page).toHaveURL(/#retraites-annuites/);
  await expect(age).toBeHidden();
  const years = page.locator('#retraites-annuites .divergence-record');
  await expect(years).toHaveCount(4);
  const mikolajczak = years.filter({ hasText: 'Antoine Mikolajczak' });
  await expect(mikolajczak).toContainText('42 annuités');
  await expect(mikolajczak.locator('h3 a')).toHaveAttribute(
    'href',
    '/mesures/mikolajczak-annuites-penibilite/',
  );
  await page.reload();
  await expect(page.locator('#retraites-annuites')).toBeVisible();
  await topics.selectOption('fiscalite-seuil-exoneration-heritage');
  await expect(
    page.locator('#fiscalite-seuil-exoneration-heritage'),
  ).toContainText('150 000');
  await page.goto('/divergences/#inconnu');
  const conditions = page.locator('#retraites-conditions-depart');
  await expect(conditions).toBeVisible();
  await expect(conditions.locator('[data-position-profile]')).toHaveCount(17);
  await expect(
    conditions.locator('[data-position-profile="tondelier"]'),
  ).toHaveCount(0);
  await expect(
    conditions.locator('[data-position-profile="mikolajczak"]'),
  ).toContainText('la réduire selon la pénibilité');
  await expect(conditions).toContainText('Marine Le Pen');
  await expect(conditions).toContainText('Parti socialiste');
  await expect(conditions).toContainText('Olivier Becht');
  await expect(conditions).toContainText('Sébastien Bonnal');
  await expect(conditions).not.toContainText('Karim Bouamrane');
  await topics.selectOption('climat-prix-energie');
  const energy = page.locator('#climat-prix-energie');
  await expect(
    energy.getByRole('link', {
      name: 'Raphaël Glucksmann et Yannick Jadot',
      exact: true,
    }),
  ).toHaveAttribute('href', '/candidats/glucksmann/');
  const ps = energy.getByText('Parti socialiste', { exact: true });
  await expect(ps).toBeVisible();
  await expect(
    energy.getByRole('link', { name: /Étendre les tarifs réglementés/ }),
  ).toHaveAttribute('href', '/mesures/ps-climat-tarifs-reglementes/#version-1');
});

test('les nouveaux parcours restent lisibles à 320 pixels et ne chargent aucun tiers', async ({
  page,
}) => {
  const errors: string[] = [],
    external: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (!request.url().startsWith(`${testOrigin}/`))
      external.push(request.url());
  });
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [
      '/candidats/',
      '/candidats/kazib/',
      '/candidats/agnelli/',
      '/divergences/',
      '/credits-photos/',
    ]) {
      await page.goto(path);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > innerWidth + 1,
        ),
        `${path} at ${width}`,
      ).toBe(false);
    }
    await page.goto('/divergences/');
    const selection = page.getByRole('combobox', { name: 'Sujet à comparer' });
    for (const axis of [
      'retraites-age-depart',
      'retraites-annuites',
      'travail-smic-mensuel-net',
      'fiscalite-seuil-exoneration-heritage',
      'climat-nouveaux-epr2',
      'climat-reacteurs-duree-exploitation-maximale',
      'travail-duree-hebdomadaire',
    ]) {
      await selection.selectOption(axis);
      await page.evaluate(() => document.fonts.ready);
      const outside = await page
        .locator(`#${axis} .divergence-svg`)
        .evaluate((chart) => {
          const svg = chart as SVGSVGElement,
            box = svg.viewBox.baseVal;
          return [
            ...svg.querySelectorAll<SVGGraphicsElement>(
              '[data-halo],[data-point-value],[data-axis-ticks] text',
            ),
          ].some((node) => {
            const b = node.getBBox();
            return (
              b.x < -1 ||
              b.y < -1 ||
              b.x + b.width > box.width + 1 ||
              b.y + b.height > box.height + 1
            );
          });
        });
      expect(outside, `${axis} at ${width}`).toBe(false);
    }
  }
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
});

test('le menu mobile ouvre les rubriques au clavier et rend le focus à la fermeture', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/candidats/');
  const menu = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(menu.getByRole('link')).toHaveCount(4);
  const summary = page.locator('.site-directory summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  const tools = page.getByRole('navigation', { name: 'Rubriques et outils' });
  await page.keyboard.press('Tab');
  const candidates = tools.getByRole('link', {
    name: 'Candidats et programmes',
    exact: true,
  });
  await expect(candidates).toBeFocused();
  await expect(candidates).toHaveAttribute('aria-current', 'page');
  await expect(tools.getByRole('link', { name: 'Le Radar' })).toBeVisible();
  await expect(
    page.locator('.site-navigation').getByRole('link', { name: 'Sondages' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tools).toBeHidden();
  await expect(summary).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await summary.click();
  await tools.getByRole('link', { name: 'Toutes les rubriques' }).click();
  await expect(
    page.getByRole('heading', { name: 'Toutes les rubriques', exact: true }),
  ).toBeVisible();
  await page
    .getByRole('link', { name: 'Chronologie', exact: true })
    .first()
    .click();
  await expect(page).toHaveURL(/\/campagne\//);
});

test('les cartes et leurs sources restent lisibles sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/divergences/');
  await expect(page.locator('.divergence-positions:visible')).toHaveCount(
    positions.length,
  );
  await expect(page.locator('.divergence-panel:visible')).toHaveCount(
    await page.locator('[data-axis-link]').count(),
  );
  await page
    .locator('[data-axis-link="institutions-ecrire-constitution"]')
    .click();
  await expect(page).toHaveURL(/#institutions-ecrire-constitution$/);
  await expect(page.locator('#institutions-ecrire-constitution')).toContainText(
    'Benoît Mathieu',
  );
  await expect(
    page.locator('.divergence-record .source-links a').first(),
  ).toBeVisible();
  await context.close();
});
