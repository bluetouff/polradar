import { expect, test } from '@playwright/test';
import votes from '../../src/data/legislative-votes.json' with { type: 'json' };
import tracks from '../../src/data/proposal-evolution.json' with { type: 'json' };
import housing from '../../src/data/territoires/sru.json' with { type: 'json' };
import { electricityComparison } from '../../src/lib/electricity-tax.mjs';

test('le menu laisse la place aux libellés agrandis', async ({ page }) => {
  for (const width of [320, 360, 390, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/recherche/');
    const layout = await page.evaluate(async () => {
      document.documentElement.style.setProperty(
        'font-size',
        '200%',
        'important',
      );
      await document.fonts.ready;
      const mark = document.querySelector('.wordmark')!.getBoundingClientRect();
      const actions = document
        .querySelector('.masthead-actions')!
        .getBoundingClientRect();
      return {
        overlap:
          mark.left < actions.right &&
          actions.left < mark.right &&
          mark.top < actions.bottom &&
          actions.top < mark.bottom,
        labelsOutside: Array.from(
          document.querySelectorAll('.site-navigation a'),
        ).filter((link) => link.scrollWidth > link.clientWidth + 1).length,
        pageWidth: document.documentElement.scrollWidth,
      };
    });
    expect(layout.overlap, `Barre supérieure à ${width} px`).toBe(false);
    expect(layout.labelsOutside, `Navigation à ${width} px`).toBe(0);
    expect(layout.pageWidth, `Page à ${width} px`).toBeLessThanOrEqual(width);
    const directory = page.locator('.site-directory summary');
    await directory.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.site-directory nav')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(directory).toBeFocused();
  }
});

test('les en-têtes éditoriaux et le comparateur se replient avec le texte agrandi', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const views = [
    ['/comparer/', '.compare-hero, .compare-builder, .compare-person'],
    ['/candidats/philippe/', '.candidate-hero, .profile-figures'],
    ['/breves/edition/2026-11-26/', '.edition-header, .day-facts'],
    ['/studio/', '.studio-title, .studio-proof-head'],
    ['/statistiques/', '.corpus-hero, .corpus-readouts, .corpus-inventory'],
  ];
  for (const [path, sections] of views) {
    await page.goto(path);
    if (path === '/comparer/') {
      await expect(page.locator('.compare-builder')).toBeVisible();
    }
    await page.evaluate(async () => {
      document.documentElement.style.setProperty(
        'font-size',
        '200%',
        'important',
      );
      await document.fonts.ready;
    });
    const overflow = await page
      .locator(sections)
      .evaluateAll((items) =>
        items.some((item) => item.scrollWidth > item.clientWidth + 1),
      );
    expect(overflow, path).toBe(false);
  }
});

test('les nouveaux décryptages relient le graphique aux données et aux textes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/dossiers/');
  const dossiers = page.locator('.digest-grid');
  const filter = page.locator('[data-reading-index="lectures"] input');
  await filter.fill('sondages');
  await expect(
    dossiers.locator('a[href="/dossiers/archives-sondages-2023-2024/"]'),
  ).toBeVisible();
  await filter.fill('électricité');
  await dossiers.locator('a[href="/dossiers/electricite-tva-accise/"]').click();
  const electricity = electricityComparison(6, 2200)!;
  const expected = [
    electricity.current,
    ...electricity.alternatives.map((x) => x.amount),
  ];
  const diagram = page.locator('.dossier-chart');
  const format = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2 });
  for (const cents of expected) {
    await expect(diagram).toContainText(format.format(cents / 100));
  }
  await expect(
    page.getByRole('link', {
      name: 'Saisir ses kilowattheures dans le simulateur',
    }),
  ).toHaveAttribute('href', '/economie/simulateurs/electricite/');

  await page.goto('/dossiers/logement-social-communes/');
  for (const code of ['69123', '35238'] as const) {
    await expect(diagram).toContainText(housing[code].rate!.replace('%', ' %'));
  }
  await expect(
    page.getByRole('link', { name: 'Notice et CSV du 11 août 2026' }),
  ).toHaveAttribute(
    'href',
    'https://www.data.gouv.fr/datasets/communes-et-inventaire-sru',
  );

  await page.goto('/dossiers/droits-de-succession/');
  await expect(diagram.getByRole('img')).toHaveAccessibleName(
    /50 000 euros restants/,
  );
  await expect(
    page.getByRole('link', { name: 'Exemple et barème de Service Public' }),
  ).toHaveAttribute(
    'href',
    'https://www.service-public.gouv.fr/particuliers/vosdroits/F35794',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('les premières données sont visibles sur un téléphone sans défiler', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const cases = [
    ['/', '.cover-story h2'],
    ['/sondages/', '#poll-bars .poll-bar-row'],
    ['/mesures/', '#measure-results h3'],
    ['/numerique/ce-qui-changerait/', '.law-card h3'],
    ['/votes/', '.subject-card .vote-preview strong'],
    ['/en/votes/', '.subject-card .vote-preview strong'],
    ['/evolution/', '#ce-qui-a-change .documentary-header strong'],
    ['/budget-programmes/', '.budget-number'],
    ['/recherche/', '#search-discovery h2'],
    ['/candidats/attal/', '#mesures-du-candidat'],
  ];
  for (const [route, target] of cases) {
    await page.goto(route);
    await page.evaluate(() => document.fonts.ready);
    await expect(page.locator(target).first(), route).toBeInViewport({
      ratio: 0.9,
    });
    if (route === '/') {
      const brief = page.locator('.home-brief-lead h3 a');
      await expect(page.locator(target)).toHaveText(
        (await brief.textContent()) ?? '',
      );
      await expect(
        page
          .locator('#front-preview')
          .getByRole('link', { name: 'Lire la brève' }),
      ).toBeInViewport({ ratio: 0.9 });
      await expect(
        page
          .getByRole('navigation', { name: 'Navigation principale' })
          .getByRole('link', { name: 'Comparer', exact: true }),
      ).toBeInViewport({ ratio: 0.9 });
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      route,
    ).toBeLessThanOrEqual(390);
  }
});

test('les graphiques de synthèse comptent chaque scrutin et chaque dossier une fois, même sans script', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  for (const [route, expected] of [
    ['/votes/', votes.ballots.length],
    ['/evolution/', tracks.tracks.length],
  ] as const) {
    await page.goto(route);
    const chart = page.locator('figure.distribution');
    const counts = await chart.locator('li b').allTextContents();
    expect(counts.map(Number).reduce((a, b) => a + b, 0)).toBe(expected);
    const widths = await chart
      .locator('svg rect')
      .evaluateAll((rects) =>
        rects.map((rect) => Number(rect.getAttribute('width'))),
      );
    expect(widths).toEqual(counts.map(Number));
  }
  await page.goto('/votes/');
  const link = page.locator('.subject-card').first();
  await expect(link.locator('.vote-preview')).toBeVisible();
  await link.click();
  await expect(
    page.locator('[data-vote-case] .ballot-chart').first(),
  ).toBeVisible();
  await page.goto('/mesures/');
  await page.locator('a[data-filter-theme="retraites"]').click();
  await expect(page).toHaveURL(/\/themes\/retraites\/$/);
  await context.close();
});

test('choisir un thème ramène aux mesures correspondantes', async ({
  page,
}) => {
  await page.goto('/mesures/#candidate=attal');
  await expect(page.locator('[name="candidate"]')).toHaveValue('attal');
  await page.locator('a[data-filter-theme="retraites"]').click();
  await expect(page).toHaveURL(/#theme=retraites$/);
  await expect(page.locator('[name="theme"]')).toHaveValue('retraites');
  await expect(page.locator('[name="candidate"]')).toHaveValue('');
  await expect(page.locator('#resultats')).toBeFocused();
  await expect(page.locator('#measure-results h3').first()).toBeInViewport();
});

test('le dossier retraites met à jour le graphique sans transmettre la génération', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (event) => requests.push(event.url()));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/dossiers/retraites-ages-et-conditions/');
  await expect(page.locator('.retirement-board')).toContainText('64 ans');
  const before = requests.length;
  await page.getByLabel('Période de naissance').selectOption('1966');
  await expect(page.locator('.retirement-board')).toContainText(
    '63 ans et 3 mois',
  );
  await expect(page.locator('[data-cohort-status]')).toContainText('1966');
  const svg = page.getByRole('link', { name: 'Télécharger le graphique SVG' });
  await expect(svg).toHaveAttribute('href', /^data:image\/svg\+xml;base64,/);
  const waiting = page.waitForEvent('download');
  await svg.click();
  expect((await waiting).suggestedFilename()).toBe(
    'polradar-retraites-1966.svg',
  );
  await expect(page.locator('#comptes meter')).toHaveCount(4);
  await expect(page.locator('.retirement-panel dl > div > dt')).toHaveCount(12);
  const topicTargets = page.locator('.retirement-questions a');
  await expect(topicTargets.first()).toBeVisible();
  const minimum = await topicTargets.evaluateAll((links) =>
    Math.min(...links.map((link) => link.getBoundingClientRect().height)),
  );
  expect(minimum).toBeGreaterThanOrEqual(44);
  expect(requests.slice(before).filter((url) => url.includes('1966'))).toEqual(
    [],
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(321);
});
