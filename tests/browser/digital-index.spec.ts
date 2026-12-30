import { expect, test } from '@playwright/test';

test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 800 } });

test('le sommaire numérique relie les faits à leurs sources et les propositions aux fiches datées', async ({
  page,
  request,
}) => {
  const { digital } = await (await request.get('/api/dossiers.json')).json();
  await page.goto('/numerique/');
  const ids = new Set<string>();
  for (const { id, measureIds } of digital.topics) {
    const row = page.locator(`#sujets [data-topic="${id}"]`);
    await expect(row).toContainText(`${measureIds.length} fiches`);
    await expect(row.locator('rect')).toHaveAttribute(
      'width',
      String(measureIds.length),
    );
    for (const record of measureIds) ids.add(record);
  }
  await expect(page.locator('#sujets p')).toContainText(
    `${ids.size} fiches numériques`,
  );
  for (const item of await page.locator('.news article').all()) {
    await expect(item.locator('time')).toHaveAttribute(
      'datetime',
      /^\d{4}-\d\d-\d\d$/,
    );
    await expect(item.locator('a[href^="https://"]').first()).toBeVisible();
  }
  const links = await page
    .locator('.positions a')
    .evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href')!));
  expect(links.length).toBeGreaterThan(1);
  for (const href of links) {
    const [, id, version] =
      href.match(/^\/mesures\/([a-z0-9-]+)\/#(version-\d+)$/) ?? [];
    expect(ids.has(id)).toBe(true);
    await page.goto(href);
    await expect(page.locator(`#${version}`)).toBeVisible();
  }
});

test('la rubrique numérique et le changement de sujet fonctionnent au clavier sans script', async ({
  page,
}) => {
  await page.goto('/numerique/');
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.setViewportSize({ width: 320, height: 800 });
  const subjects = page
    .getByRole('navigation', { name: 'Explorer le numérique' })
    .getByRole('link', { name: 'Sujets' });
  await subjects.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#sujets h2')).toBeInViewport();
  await page.locator('[data-topic="protection"]').click();
  await expect(page.locator('.digital-card').first()).toBeInViewport();
  const menu = page.locator('.topic-tools summary');
  await menu.focus();
  await page.keyboard.press('Space');
  await expect(
    page.locator('.digital-topics [aria-current="page"]'),
  ).toContainText('Données et protection');
  await page.keyboard.press('Tab');
  const first = page.locator('.digital-topics a').first();
  await expect(first).toBeFocused();
  expect(
    await first.evaluate((el) => getComputedStyle(el).outlineStyle),
  ).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/numerique\/services-publics\/$/);
});

for (const edition of [
  {
    path: '/numerique/',
    nav: 'Explorer le numérique',
    links: ['Sujets', 'Candidats', 'Droit', 'Recherche'],
    candidates: '/numerique/candidats/',
    search: '/recherche/#type=mesure&theme=numerique',
    compare: 'comparer/chiffrement/',
    law: 'ce-qui-changerait/',
  },
  {
    path: '/en/digital/',
    nav: 'Explore digital policy',
    links: ['Topics', 'Candidates', 'Current law', 'Search'],
    candidates: '/en/digital/candidates/',
    search: '/en/search/#q-local=digital+policy',
    compare: 'compare/chiffrement/',
    law: 'law/',
  },
]) {
  test(`les cartes de navigation de ${edition.path} sont visibles et utilisables au clavier`, async ({
    page,
  }) => {
    await page.goto(edition.path);
    const nav = page.getByRole('navigation', { name: edition.nav });
    const [topics, candidates, law, search] = edition.links.map((name) =>
      nav.getByRole('link', { name, exact: true }),
    );
    await expect(nav.locator('[aria-current]')).toHaveCount(0);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const link of [topics, candidates, law, search]) {
        await expect(link).toBeInViewport();
        const bounds = await link.boundingBox();
        expect(bounds?.width).toBeGreaterThanOrEqual(44);
        expect(bounds?.height).toBeGreaterThanOrEqual(44);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      }
    }

    await page.setViewportSize({ width: 320, height: 900 });
    await topics.focus();
    expect(
      await topics.evaluate((el) => getComputedStyle(el).outlineWidth),
    ).toBe('2px');
    await page.keyboard.press('Tab');
    await expect(candidates).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(law).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(search).toBeFocused();
    await expect(search).toHaveAttribute('href', edition.search);
    await law.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#droit h2')).toBeInViewport();
    await candidates.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(edition.candidates);
  });

  test(`les sous-pages de ${edition.path} indiquent la rubrique active`, async ({
    page,
  }) => {
    const destinations = [
      edition.path + '#sujets',
      edition.candidates,
      edition.path + '#droit',
    ];
    const cases = [
      { url: edition.path + 'protection/', active: 0 },
      { url: edition.candidates, active: 1 },
      { url: edition.path + edition.compare, active: 0 },
      { url: edition.path + edition.law, active: 2 },
      {
        url:
          edition.path + edition.law + 'donnees-personnelles/recommandations/',
        active: 2,
      },
    ];
    for (const { url, active } of cases) {
      await page.goto(url);
      const nav = page.getByRole('navigation', { name: edition.nav });
      const cards = nav.locator('.mast-card');
      const selected = nav.locator('[aria-current]');
      await expect(cards).toHaveText(edition.links.slice(0, 3));
      await expect(selected).toHaveText(edition.links[active]);
      await expect(selected).toHaveAttribute(
        'aria-current',
        active === 1 ? 'page' : 'true',
      );
      for (const width of [320, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(selected.locator('.i-check')).toBeInViewport();
        const bounds = await cards.evaluateAll((links) =>
          links.map((link) => {
            const rect = link.getBoundingClientRect();
            return {
              top: rect.top,
              right: rect.right,
              width: rect.width,
              height: rect.height,
            };
          }),
        );
        expect(new Set(bounds.map(({ top }) => top)).size).toBe(1);
        for (const box of bounds) {
          expect(box.right).toBeLessThanOrEqual(width);
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
      }
      for (const [i, href] of destinations.entries()) {
        await expect(cards.nth(i)).toHaveAttribute('href', href);
      }
    }

    await page.setViewportSize({ width: 320, height: 840 });
    const nav = page.getByRole('navigation', { name: edition.nav });
    const topics = nav.getByRole('link', {
      name: edition.links[0],
      exact: true,
    });
    await topics.press('Enter');
    await expect(page).toHaveURL(destinations[0]);
    await expect(page.locator('#sujets h2')).toBeInViewport();
    const law = nav.getByRole('link', { name: edition.links[2], exact: true });
    await law.press('Enter');
    await expect(page).toHaveURL(destinations[2]);
    await expect(page.locator('#droit h2')).toBeInViewport();
  });
}

for (const edition of [
  {
    home: '/',
    digital: '/numerique/',
    heading: 'Propositions sur le numérique',
    name: /Comment protéger les ados/,
  },
  {
    home: '/en/',
    digital: '/en/digital/',
    heading: 'Digital policy proposals',
    name: /How can we protect teenagers/,
  },
]) {
  test(`l’accueil ${edition.home} rend la rubrique numérique accessible sans script`, async ({
    page,
  }) => {
    await page.goto(edition.home);
    const card = page.getByRole('link', { name: edition.name });
    await expect(card).toBeVisible();
    const bounds = await page.evaluate(() => ({
      card: document.querySelector('.home-digital')!.getBoundingClientRect()
        .top,
      cover: document.querySelector('#front-preview')!.getBoundingClientRect()
        .bottom,
      briefs: document.querySelector('.home-briefs')!.getBoundingClientRect()
        .top,
    }));
    expect(bounds.card).toBeGreaterThanOrEqual(bounds.cover);
    expect(bounds.card).toBeLessThan(bounds.briefs);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(card).toBeInViewport();
    await page.setViewportSize({ width: 320, height: 800 });
    await expect(card.locator('img')).toHaveJSProperty('complete', true);
    expect(
      await card
        .locator('img')
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    ).toBeGreaterThan(0);
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(edition.digital + '$'));
    await expect(
      page.getByRole('heading', { name: edition.heading }),
    ).toBeVisible();
    if (edition.home === '/en/') {
      const record = page.locator('.positions a').first();
      const href = await record.getAttribute('href');
      expect(href).toMatch(/^\/en\/(records|candidates)\//);
      await record.click();
      const marker = new URL(page.url()).hash;
      expect(marker).toMatch(/-v\d+$/);
      await expect(page.locator(marker)).toBeVisible();
    }
  });
}
