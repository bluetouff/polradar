import { test, expect } from '@playwright/test';
import economy from '../../src/data/economy.json' with { type: 'json' };
import budget from '../../src/data/budget.json' with { type: 'json' };

test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 840 } });

test('les séries économiques et leurs valeurs restent lisibles sans JavaScript', async ({
  page,
  request,
}) => {
  await page.goto('/economie/');
  await expect(
    page.getByRole('heading', { name: 'Économie', level: 1 }),
  ).toBeVisible();
  const catalogue = page.getByRole('region', {
    name: 'Indicateurs économiques',
  });
  await expect(catalogue.locator('.economy-card')).toHaveCount(18);
  await page.getByRole('link', { name: 'Toutes les séries' }).press('Enter');
  await expect(catalogue.getByRole('heading', { level: 2 })).toBeFocused();
  await catalogue
    .getByRole('link', { name: 'Inflation harmonisée', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Inflation harmonisée', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('img', { name: /^Inflation harmonisée/ }),
  ).toBeVisible();
  await page.getByText('Toutes les observations', { exact: true }).click();
  await expect(page.getByRole('table')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const response = await request.get('/api/economie.json');
  expect(response.ok()).toBe(true);
  expect((await response.json()).series).toHaveLength(18);
  const downloading = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Données CSV' }).click();
  expect((await downloading).suggestedFilename()).toBe('polradar-economie.csv');
  const csv = await request.get('/api/economie-csv.txt');
  expect(csv.ok()).toBe(true);
  const inflation = economy.series.find((row) => row.id === 'inflation')!;
  const [period, value] = inflation.observations
    .filter((row) => row[1] !== null)
    .at(-1)!;
  expect(await csv.text()).toContain(`inflation;FR;M;${period};${value};%;`);
});

test('les chiffres du débat relient les dernières observations à leurs preuves et aux outils', async ({
  page,
}) => {
  await page.goto('/donnees/');
  await page
    .getByRole('link', {
      name: 'Consulter les chiffres et les vérifications économiques',
    })
    .press('Enter');
  const debates = page.getByRole('region', { name: 'Chiffres et débats' });
  await expect(debates.getByRole('article')).toHaveCount(3);

  const inflation = debates.getByRole('article', {
    name: 'Inflation harmonisée',
  });
  const series = economy.series.find(({ id }) => id === 'inflation')!;
  const observations = series.observations
    .filter(([, value]) => value !== null)
    .slice(-2)
    .reverse();
  const month = new Intl.DateTimeFormat('fr-FR', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  const [[latestPeriod, latestValue], [priorPeriod, priorValue]] = observations;
  await expect(inflation.locator('.debate-value')).toContainText(
    `${latestValue!.replace('.', ',')} % sur un an`,
  );
  await expect(inflation.locator('.debate-period')).toContainText(
    month.format(new Date(`${latestPeriod}-01T12:00:00Z`)),
  );
  await expect(inflation.locator('.debate-previous')).toContainText(
    `${priorValue!.replace('.', ',')} % sur un an en ${month.format(new Date(`${priorPeriod}-01T12:00:00Z`))}`,
  );
  await expect(debates.getByRole('img')).toHaveCount(3);
  await expect(
    inflation.getByRole('img', { name: /^Inflation harmonisée, de / }),
  ).toBeVisible();
  await inflation
    .getByRole('link', { name: /propositions sur le coût de la vie/ })
    .press('Enter');
  await expect(page.locator('#questions-budget')).toBeVisible();

  await page.goto('/economie/');
  await debates
    .getByRole('link', { name: 'Inscrits à France Travail et chômage' })
    .press('Enter');
  await expect(
    page.locator('#arthaud-inscrits-france-travail-t1-2026'),
  ).toBeFocused();

  await page.goto('/economie/');
  await debates
    .getByRole('link', { name: /simuler une variation/i })
    .press('Enter');
  await expect(page).toHaveURL(/\/economie\/simulateur-budgetaire\/$/);
});

test('les déclarations distinguent concordance, révision et périmètre', async ({
  page,
}) => {
  await page.goto('/economie/declarations/');
  await expect(page.locator('#mercier-dette-2025')).toContainText(
    'Chiffre révisé',
  );
  await expect(
    page.locator('#mercier-dette-2025 .economy-values > div'),
  ).toHaveCount(3);
  await expect(
    page.locator('#attal-echanges-electriques-2025 .economy-values > div'),
  ).toHaveCount(2);
  await expect(page.locator('#farandou-chomage-t3-2026')).toContainText(
    'Concorde',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('une déclaration au périmètre incertain expose sa condition avant les chiffres', async ({
  page,
  request,
}) => {
  await page.goto('/economie/declarations/');
  const claim = page.getByRole('article', {
    name: 'Part des dépenses publiques dans le PIB',
  });
  await claim
    .getByRole('link', { name: 'Part des dépenses publiques dans le PIB' })
    .press('Enter');
  await expect(page).toHaveURL(/#lisnard-poids-depenses-publiques$/);
  await expect(claim).toBeFocused();
  await expect(claim.locator('.economy-result')).toHaveText(
    'Périmètre à préciser',
  );
  await expect(
    claim.getByRole('heading', { name: 'Conditions de comparaison' }),
  ).toBeVisible();
  expect(
    await claim
      .locator('blockquote, .economy-condition, .economy-values')
      .evaluateAll((nodes) => nodes.map((node) => node.tagName)),
  ).toEqual(['BLOCKQUOTE', 'DIV', 'DL']);
  await expect(claim.locator('.economy-condition')).toContainText(
    'sans indiquer l’exercice retenu',
  );
  await expect(claim.locator('.economy-values dt')).toHaveText([
    'Chiffre cité',
    'Repère statistique',
  ]);
  await expect(claim.locator('.economy-values dd').nth(0)).toContainText(
    '57,5',
  );
  await expect(claim.locator('.economy-values dd').nth(1)).toContainText(
    '57,3',
  );

  const comparable = page.locator('#labib-depenses-publiques-2019');
  await expect(comparable.locator('.economy-values dt')).toHaveText([
    'Chiffre cité',
    'Chiffre de référence',
    'Écart cité moins référence',
  ]);
  await expect(comparable.locator('.economy-values dd').last()).toContainText(
    '0,1',
  );

  const download = page.getByRole('link', { name: 'Vérifications en JSON' });
  await expect(download).toHaveAttribute(
    'href',
    '/api/documentation/verifications.json',
  );
  const response = await request.get('/api/documentation/verifications.json');
  expect(response.ok()).toBe(true);
  const exportRows = (await response.json()).items;
  const exported = exportRows.find(
    (row: { id: string }) => row.id === 'lisnard-poids-depenses-publiques',
  );
  expect(exported.result.delta).toBeNull();
  expect(exported.statement.date).toBeNull();
  expect(exported.reference.date).toBe('2026-08-28');
  await expect(claim.locator('blockquote')).toHaveAttribute(
    'cite',
    exported.statement.url,
  );
  await expect(claim.locator('.economy-statement-source a')).toHaveAttribute(
    'href',
    exported.statement.url,
  );
  await expect(
    claim
      .locator('footer')
      .getByRole('link', { name: /Insee · Dépenses et recettes publiques/ }),
  ).toHaveAttribute('href', exported.reference.url);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('les preuves relient une candidature, un thème, une mesure et les outils', async ({
  page,
}) => {
  const sectionName = 'Déclarations et chiffres publics';
  const claimTitle = 'Bâtiments publics accompagnés par ACTEE';
  const claimAnchor = '#batho-batiments-publics-accompagnes-actee';
  await page.goto('/candidats/batho/');
  const statementLink = page
    .getByRole('region', { name: sectionName })
    .getByRole('link', { name: claimTitle });
  await statementLink.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(new RegExp(claimAnchor + '$'));

  const claim = page.locator(claimAnchor);
  await expect(claim).toContainText(/13\s824/);
  const measure = claim.getByRole('link', { name: /Renouveler ACTEE/ });
  await measure.click();
  await expect(page).toHaveURL(
    /batho-renouveler-actee-renovation-batiments-publics/,
  );
  await expect(
    page
      .getByRole('region', { name: sectionName })
      .getByRole('link', { name: claimTitle }),
  ).toHaveAttribute('href', '/economie/declarations/' + claimAnchor);

  await page.goto('/themes/climat/');
  await expect(
    page
      .getByRole('region', { name: sectionName })
      .getByRole('link', { name: claimTitle }),
  ).toHaveAttribute('href', '/economie/declarations/' + claimAnchor);

  await page.goto(
    '/economie/declarations/#egger-delai-examen-projet-loi-finances',
  );
  await expect(
    page.locator('#egger-delai-examen-projet-loi-finances').getByRole('link', {
      name: 'Simulateur des finances publiques',
    }),
  ).toHaveAttribute('href', '/economie/simulateur-budgetaire/');
});

test('les 18 cartes économiques gardent leurs graduations et le contraste sur leur surface réelle', async ({
  page,
}) => {
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/economie/');
    if (width > 760) {
      await expect(
        page
          .getByRole('navigation', { name: 'Navigation principale' })
          .getByRole('link', { name: 'Économie', exact: true }),
      ).toHaveAttribute('aria-current', 'page');
    }
    const ratios = await page
      .locator('.economy-atlas .economy-card')
      .evaluateAll((cards) => {
        const light = (rgb: string) => {
          const channels = rgb
            .match(/[\d.]+/g)!
            .slice(0, 3)
            .map((n) => Number(n) / 255)
            .map((v) =>
              v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
            );
          return (
            channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
          );
        };
        const ratio = (a: number, b: number) =>
          (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return cards.map((card) => {
          const style = getComputedStyle(card);
          const bg = light(style.backgroundColor);
          const nodes = card.querySelectorAll(
            'h4 a, .economy-reading > *, p, .economy-scale, figcaption',
          );
          return {
            surface: style.backgroundImage,
            text: Math.min(
              ...Array.from(nodes, (n) =>
                ratio(light(getComputedStyle(n).color), bg),
              ),
            ),
            line: ratio(
              light(
                getComputedStyle(card.querySelector('.economy-line')!).stroke,
              ),
              bg,
            ),
            graduations: card.querySelectorAll('.economy-scale > span').length,
          };
        });
      });
    expect(ratios).toHaveLength(economy.series.length);
    for (const card of ratios) {
      expect(card.surface).toBe('none');
      expect(card.text).toBeGreaterThanOrEqual(4.5);
      expect(card.line).toBeGreaterThanOrEqual(3);
      expect(card.graduations).toBe(2);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
test('les comptes annuels présentent les flux et la dette avec leur tableau sans script', async ({
  page,
}) => {
  await page.goto('/economie/finances-publiques/');
  const shortcuts = page.getByRole('navigation', {
    name: 'Outils et analyse des finances publiques',
  });
  await expect(shortcuts.getByRole('link')).toHaveCount(3);
  await expect(
    shortcuts.getByRole('link', { name: /Trajectoires de dette publique/ }),
  ).toHaveAttribute('href', '/economie/scenarios/dette/');
  await expect(
    shortcuts.getByRole('link', { name: /Suppression des régions/ }),
  ).toHaveAttribute('href', '/dossiers/suppression-regions-contre-chiffrage/');
  await shortcuts
    .getByRole('link', { name: /Simulateur des finances publiques/ })
    .press('Enter');
  await expect(page).toHaveURL(/\/economie\/simulateur-budgetaire\/$/);
  await page.goBack();
  await expect(
    page.getByRole('heading', { name: 'Recettes et dépenses de l’année' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Dette en fin d’année' }),
  ).toBeVisible();
  await page.locator('.accounts-values summary').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('table')).toBeVisible();
  await expect(page.locator('.accounts-values tbody tr')).toHaveCount(
    budget.history.length + 1,
  );
  await expect(page.locator('.accounts-values tbody tr').last()).toContainText(
    (-budget.values.deficit).toLocaleString('fr-FR'),
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('le suivi d’Économie est accessible au clavier et sépare les chiffres nouveaux des révisions', async ({
  page,
}) => {
  await page.goto('/economie/');
  await page.getByRole('link', { name: 'Ce qui a changé' }).press('Enter');
  const changes = page.getByRole('region', { name: 'Ce qui a changé' });
  await expect(changes.getByRole('heading', { level: 2 })).toBeFocused();
  const revisions = changes.getByRole('article', { name: 'Révisions' });
  if (await revisions.count()) {
    await expect(
      changes.getByRole('article', { name: 'Nouveaux chiffres' }),
    ).toBeVisible();
    const more = revisions.locator('summary');
    if (await more.count()) {
      await more.press('Enter');
      await expect(revisions.locator('details[open]')).toBeVisible();
    }
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('Économie place les finances publiques avant les courbes et relie l’historique à chaque série', async ({
  page,
}) => {
  await page.goto('/economie/');
  const shortcuts = page.getByRole('navigation', {
    name: 'Dans la rubrique Économie',
  });
  const finance = shortcuts.getByRole('link', { name: /Finances publiques/ });
  await expect(finance).toHaveAttribute(
    'href',
    '/economie/finances-publiques/',
  );
  const chart = page.getByRole('region', { name: 'Chiffres et débats' });
  expect((await finance.boundingBox())!.y).toBeLessThan(
    (await chart.boundingBox())!.y,
  );

  const changes = page.getByRole('region', { name: 'Ce qui a changé' });
  await changes.getByRole('link', { name: 'Voir l’historique' }).press('Enter');
  await expect(page).toHaveURL(/\/economie\/historique\/$/);
  const index = page.getByRole('navigation', { name: 'Indicateurs révisés' });
  await index
    .getByRole('link', { name: 'Inflation harmonisée' })
    .press('Enter');
  const inflation = page.getByRole('region', { name: 'Inflation harmonisée' });
  await expect(inflation.getByRole('heading')).toBeFocused();
  const november = inflation.locator('li').filter({
    has: page.locator('time[datetime="2026-12-17T14:27:28+00:00"]'),
  });
  await expect(november.locator('.change-value')).toContainText(
    '3,1 % sur un an',
  );
  await expect(november.locator('.change-value')).toContainText('3,2');
  await expect(
    inflation.getByRole('link', { name: 'Voir la série' }),
  ).toHaveAttribute('href', '/economie/inflation/');
  const youth = page.getByRole('region', {
    name: 'Chômage des moins de 25 ans',
  });
  await youth.locator('summary').press('Enter');
  await expect(youth.locator('details[open]')).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('les badges mènent aux chiffres et le retour à la carte conserve le filtre en FR et EN', async ({
  page,
}) => {
  for (const {
    root,
    archive,
    group,
    label,
    all,
    revised,
    newLabel,
    newBadgeLabel,
    newGroup,
    backLabel,
    backToCatalogue,
    catalogueAnchor,
    noResults,
    noNewResults,
  } of [
    {
      root: '/economie/',
      archive: 'historique/',
      group: 'Révisions',
      label: 'Révisé',
      all: 'Tous',
      revised: 'Révisés',
      newLabel: 'Nouveaux',
      newBadgeLabel: 'Nouveau',
      newGroup: 'Nouveaux chiffres',
      backLabel: 'Retour à la carte',
      backToCatalogue: 'Retour aux cartes',
      catalogueAnchor: '#indicateurs',
      noResults: /Aucun indicateur révisé|Aucune comparaison fiable/,
      noNewResults: /Aucun nouveau chiffre|Aucune comparaison fiable/,
    },
    {
      root: '/en/economy/',
      archive: 'history/',
      group: 'Revisions',
      label: 'Revised',
      all: 'All',
      revised: 'Revised',
      newLabel: 'New',
      newBadgeLabel: 'New',
      newGroup: 'New figures',
      backLabel: 'Back to card',
      backToCatalogue: 'Back to cards',
      catalogueAnchor: '#indicators',
      noResults: /No indicators were revised|No reliable comparison available/,
      noNewResults: /No new figures|No reliable comparison available/,
    },
  ]) {
    await page.goto(root);
    const revisions = page.getByRole('article', { name: group, exact: true });
    const ids = await revisions
      .locator('.change-rows a')
      .evaluateAll((links) => [
        ...new Set(
          links.map((link) =>
            (link as HTMLAnchorElement).pathname.split('/').at(-2),
          ),
        ),
      ]);
    const destinations = ids.map((id) => `${root}${archive}#${id}`);
    const newFigures = page.getByRole('article', {
      name: newGroup,
      exact: true,
    });
    const newAnchors = await newFigures
      .locator('.change-rows li')
      .evaluateAll((rows) => {
        const anchors = new Map<string, string>();
        for (const row of rows) {
          const href = row.querySelector('a')?.getAttribute('href');
          if (href && !anchors.has(href)) anchors.set(href, `#${row.id}`);
        }
        return Object.fromEntries(anchors);
      });
    const newSeriesLinks = Object.keys(newAnchors).sort();
    const newBadges = page
      .locator('.economy-card')
      .getByRole('link', { name: new RegExp(`^${newBadgeLabel} ·`) });
    await expect(newBadges).toHaveCount(newSeriesLinks.length);
    const name = new RegExp(`^${label} ·`);
    const catalogueBadges = page
      .locator('.economy-card')
      .getByRole('link', { name });
    await expect(catalogueBadges).toHaveCount(destinations.length);
    expect(
      await catalogueBadges.evaluateAll((links) =>
        links.map((link) => link.getAttribute('href')).sort(),
      ),
    ).toEqual([...destinations].sort());

    const featured = page.locator('.economic-debates article[data-series]');
    const featuredIds = await featured.evaluateAll((cards) =>
      cards.map((card) => card.getAttribute('data-series')),
    );
    expect(
      await featured
        .getByRole('link', { name })
        .evaluateAll((links) =>
          links.map((link) => link.getAttribute('href')).sort(),
        ),
    ).toEqual(
      destinations
        .filter((_, index) => featuredIds.includes(ids[index]!))
        .sort(),
    );

    const allRadio = page.getByRole('radio', {
      name: `${all} ${economy.series.length}`,
    });
    const revisedRadio = page.getByRole('radio', {
      name: `${revised} ${destinations.length}`,
    });
    const newRadio = page.getByRole('radio', {
      name: `${newLabel} ${newSeriesLinks.length}`,
    });
    const visibleCards = page.locator(
      '.economy-catalogue-section .economy-card:visible',
    );
    const emptyResult = page.locator('.economy-filter-empty:visible');
    await expect(allRadio).toBeChecked();
    await expect(visibleCards).toHaveCount(economy.series.length);
    await allRadio.press('ArrowRight');
    await expect(revisedRadio).toBeChecked();
    await expect(revisedRadio).toBeFocused();
    await expect(visibleCards).toHaveCount(destinations.length);
    await expect(page.locator('.economy-toc')).toBeHidden();
    await expect(
      page
        .locator('.economy-group:visible')
        .filter({ hasNot: page.locator('.economy-card:visible') }),
    ).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);

    await revisedRadio.press('ArrowRight');
    await expect(newRadio).toBeChecked();
    await expect(newRadio).toBeFocused();
    await expect(visibleCards).toHaveCount(newSeriesLinks.length);
    await expect(page.locator('.economy-toc')).toBeHidden();
    expect(
      await visibleCards.evaluateAll((cards) =>
        Object.fromEntries(
          cards.map((card) => [
            card.querySelector('h4 a')?.getAttribute('href'),
            card.querySelector('.new-figure-badge')?.getAttribute('href'),
          ]),
        ),
      ),
    ).toEqual(newAnchors);
    if (newSeriesLinks.length) {
      for (const fragment of Object.values(newAnchors)) {
        await expect(
          newFigures.locator(`[id="${fragment.slice(1)}"]`),
        ).toBeVisible();
      }
      const badge = newBadges.first();
      const cardHeading = visibleCards
        .first()
        .getByRole('heading', { level: 4 });
      const cardId = await cardHeading.getAttribute('id');
      await expect(badge).toHaveText(newBadgeLabel);
      const fragment = (await badge.getAttribute('href'))!;
      await badge.press('Enter');
      await expect(page).toHaveURL(`${root}${fragment}`);
      const target = newFigures.locator(`[id="${fragment.slice(1)}"]`);
      await expect(target).toBeFocused();
      await expect(target.locator('.change-value strong')).toHaveText(/^-?\d/);
      const back = target.getByRole('link', {
        name: new RegExp(`^${backLabel} ·`),
      });
      await expect(back).toHaveAttribute('href', `#${cardId}`);
      await back.press('Enter');
      await expect(page).toHaveURL(`${root}#${cardId}`);
      await expect(cardHeading).toBeFocused();
      await expect(newRadio).toBeChecked();
      await expect(visibleCards).toHaveCount(newSeriesLinks.length);
    } else {
      await expect(emptyResult).toHaveText(noNewResults);
    }

    await newRadio.press('ArrowRight');
    await expect(allRadio).toBeChecked();
    await expect(visibleCards).toHaveCount(economy.series.length);
    await expect(page.locator('.economy-toc')).toBeVisible();
    await allRadio.press('ArrowRight');

    const newOnly = newSeriesLinks.find(
      (href) => !ids.includes(href.split('/').at(-2)),
    );
    if (newOnly) {
      const target = newFigures.locator(
        `[id="${newAnchors[newOnly].slice(1)}"]`,
      );
      await target
        .getByRole('link', { name: backToCatalogue, exact: true })
        .press('Enter');
      await expect(page).toHaveURL(`${root}${catalogueAnchor}`);
      await expect(page.locator(catalogueAnchor)).toBeFocused();
      await expect(revisedRadio).toBeChecked();
      await expect(visibleCards).toHaveCount(destinations.length);
    }

    if (destinations.length) {
      const badge = catalogueBadges.first();
      await expect(badge).toHaveText(label);
      const target = (await badge.getAttribute('href'))!;
      const cardId = `carte-${target.split('#')[1]}`;
      await badge.press('Enter');
      await expect(page).toHaveURL(target);
      const revisionHeading = page.locator(`[id="${target.split('#')[1]}"]`);
      await expect(revisionHeading).toBeFocused();
      const back = page
        .getByRole('region', { name: await revisionHeading.innerText() })
        .getByRole('link', { name: backLabel, exact: true });
      await back.press('Enter');
      await expect(page).toHaveURL(`${root}?view=revised#${cardId}`);
      await expect(page.locator(`[id="${cardId}"]`)).toBeFocused();
    } else {
      await expect(emptyResult).toHaveText(noResults);
    }
  }
});

test.describe('filtres Économie et historique des révisions', () => {
  test.use({ javaScriptEnabled: true });

  test('les vues Révisés et Nouveaux survivent au rechargement et au partage en FR et EN', async ({
    page,
    context,
  }) => {
    for (const [root, anchor, width] of [
      ['/economie/', '#indicateurs', 320],
      ['/en/economy/', '#indicators', 1440],
    ] as const) {
      await page.setViewportSize({ width, height: 840 });
      await page.goto(`${root}?source=partage${anchor}`);
      const catalogue = page.locator('.economy-catalogue-section');
      const cards = catalogue.locator('.economy-card:visible');
      const all = catalogue.locator('input[value="all"]');
      await expect(all).toBeChecked();
      const shared = await context.newPage();
      try {
        await shared.setViewportSize({ width, height: 840 });
        for (const view of ['revised', 'new']) {
          const selector = `input[value="${view}"]`;
          const radio = catalogue.locator(selector);
          const expected = await catalogue
            .locator(`.economy-card[data-${view}]`)
            .count();
          await radio.check();
          await expect(page).toHaveURL(
            `${root}?source=partage&view=${view}${anchor}`,
          );
          await expect(cards).toHaveCount(expected);
          await page.reload();
          await expect(radio).toBeChecked();
          await expect(cards).toHaveCount(expected);
          await shared.goto(page.url());
          await expect(shared.locator(selector)).toBeChecked();
          await expect(shared.locator('.economy-card:visible')).toHaveCount(
            expected,
          );
        }
      } finally {
        await shared.close();
      }
      await all.check();
      await expect(page).toHaveURL(`${root}?source=partage${anchor}`);
      await expect(cards).toHaveCount(economy.series.length);

      const revisedURL = `${root}?view=revised${anchor}`;
      await page.goto(revisedURL);
      await page.locator('.economy-change-jump').press('Enter');
      await catalogue.locator('input[value="new"]').check();
      await page.goBack();
      await expect(page).toHaveURL(revisedURL);
      await expect(catalogue.locator('input[value="revised"]')).toBeChecked();
      await page.goForward();
      await expect(catalogue.locator('input[value="new"]')).toBeChecked();
    }
  });

  test('le lien restaure le filtre Révisés et le focus sur la carte en FR et EN', async ({
    page,
  }) => {
    for (const [root, archive, backLabel, width] of [
      ['/economie/', 'historique/', 'Retour à la carte', 320],
      ['/en/economy/', 'history/', 'Back to card', 1440],
    ] as const) {
      await page.setViewportSize({ width, height: 840 });
      await page.goto(root);
      const catalogue = page.locator('.economy-catalogue-section');
      const revised = catalogue.locator('input[value="revised"]');
      const all = catalogue.locator('input[value="all"]');
      const visibleCards = catalogue.locator('.economy-card:visible');
      await revised.check();
      const count = await visibleCards.count();
      if (count) {
        const card = visibleCards.last();
        const heading = card.getByRole('heading', { level: 4 });
        const cardId = await heading.getAttribute('id');
        const title = await heading.innerText();
        const badge = card.locator('.revision-badge');
        const destination = (await badge.getAttribute('href'))!;
        await badge.press('Enter');
        await expect(page).toHaveURL(destination);
        const back = page
          .getByRole('region', { name: title, exact: true })
          .getByRole('link', { name: backLabel, exact: true });
        await expect(back).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await back.press('Enter');
        await expect(page).toHaveURL(`${root}?view=revised#${cardId}`);
        await expect(revised).toBeChecked();
        await expect(visibleCards).toHaveCount(count);
        const target = page.locator(`[id="${cardId}"]`);
        await expect(target).toBeFocused();
        await expect(target).toBeInViewport();
        await revised.press('ArrowLeft');
        await expect(all).toBeChecked();
        await expect(page).toHaveURL(`${root}#${cardId}`);
        await expect(visibleCards).toHaveCount(economy.series.length);
      }

      await page.goto(`${root}${archive}`);
      const historical = page
        .getByRole('link', { name: backLabel, exact: true })
        .and(page.locator(`[href^="${root}#carte-"]`))
        .first();
      if (await historical.count()) {
        const destination = (await historical.getAttribute('href'))!;
        await historical.press('Enter');
        await expect(page).toHaveURL(destination);
        await expect(all).toBeChecked();
        await expect(page.locator('h4:target')).toBeFocused();
        await expect(page.locator('h4:target')).toBeInViewport();
      }
    }
  });
});

test('l’édition anglaise donne accès aux mêmes graphiques et révisions', async ({
  page,
}) => {
  await page.goto('/en/economy/');
  const shortcuts = page.getByRole('navigation', {
    name: 'Explore the economy',
  });
  await expect(
    shortcuts.getByRole('link', { name: /Public finances/ }),
  ).toHaveAttribute('href', '/en/economy/public-finances/');
  await expect(
    shortcuts.getByRole('link', { name: 'Simulators' }),
  ).toHaveAttribute('href', '/en/simulators/');
  const charts = page.getByRole('region', { name: 'Figures and debates' });
  await expect(charts.getByRole('img')).toHaveCount(3);
  await expect(
    charts.getByRole('img', { name: /Harmonised inflation, from/ }),
  ).toBeVisible();
  await expect(
    charts.getByRole('link', { name: /cost of living/ }),
  ).toHaveAttribute('href', '/en/simulators/#everyday-budget');
  const changes = page.getByRole('region', { name: 'What changed' });
  await changes
    .getByRole('link', { name: 'View revision history' })
    .press('Enter');
  await expect(page).toHaveURL(/\/en\/economy\/history\/$/);
  const inflation = page.getByRole('region', { name: 'Harmonised inflation' });
  const november = inflation.locator('li').filter({
    has: page.locator('time[datetime="2026-12-17T14:27:28+00:00"]'),
  });
  await expect(november.locator('.change-value')).toContainText(
    '3.1 % year on year',
  );
  await expect(
    page.locator('link[rel="alternate"][hreflang="fr"]'),
  ).toHaveAttribute('href', 'https://polradar.fr/economie/historique/');
  await page.goto('/en/economy/public-finances/');
  const financeLinks = page.getByRole('navigation', {
    name: 'Public finance tools and analysis',
  });
  await expect(financeLinks.getByRole('link')).toHaveCount(3);
  await expect(
    financeLinks.getByRole('link', { name: /Abolishing the regions/ }),
  ).toHaveAttribute(
    'href',
    '/en/explainers/suppression-regions-contre-chiffrage/',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
