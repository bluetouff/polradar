import { expect, test } from '@playwright/test';
const housing = '/questions/logement-obligations-parc-social/';
const health = '/questions/sante-installation-medecins/';
test('la recherche SRU affiche le statut et exporte la commune effectivement sélectionnée', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(housing);
  const lookup = page.locator('[data-sru-summary]');
  const result = lookup.locator('[data-sru-result]');
  const rate = result.locator('[data-sru-rate]');
  const status = result.locator('[data-sru-status]');
  const target = result.locator('[data-sru-target]');
  const scale = result.locator('[data-sru-scale]');
  const fill = scale.locator('[data-sru-fill]');
  const marker = scale.locator('[data-sru-marker]');
  await expect(rate).toHaveText('23,21 %');
  await expect(status).toHaveText('Sous l’objectif');
  await expect(target).toHaveText('25 %');
  expect(Number(await fill.getAttribute('width'))).toBeLessThan(
    Number(await marker.getAttribute('x1')),
  );
  await lookup.evaluate((element) =>
    element.scrollIntoView({ block: 'start' }),
  );
  const bounds = (await result.boundingBox())!;
  const nav = (await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .boundingBox())!;
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(nav.y);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  const input = page.getByRole('searchbox', {
    name: 'Nom de commune ou code Insee',
  });
  await input.fill('97120');
  await input.press('Enter');
  await expect(page).toHaveURL(/#commune=97120$/);
  await expect(rate).toHaveText('121,87 %');
  await expect(lookup.locator('[data-place]')).toBeFocused();
  await expect(status).toHaveText('Au-dessus de l’objectif');
  await expect(scale.locator('[data-sru-end]')).toHaveText('125 %');
  expect(Number(await fill.getAttribute('width'))).toBeGreaterThan(
    Number(await marker.getAttribute('x1')),
  );
  await page.getByText('Exporter le graphique', { exact: true }).click();
  const code = await page.locator('#territory-embed').inputValue();
  const image = Buffer.from(
    code.match(/base64,([^"]+)/)![1],
    'base64',
  ).toString();
  expect(image).toContain('Pointe-à-Pitre');
  expect(image).toContain('125 %');
  expect(image).not.toContain('<script');
  await expect(page.locator('[data-download]')).toHaveAttribute(
    'download',
    'polradar-sru-97120.svg',
  );
  await input.fill('01001');
  await input.press('Enter');
  await expect(page.locator('[data-facts]')).toContainText(
    'absente du fichier',
  );
  await expect(page.locator('[data-local-figure]')).toBeHidden();
  await expect(result).toBeHidden();
  await page.goto(housing + '#commune=59002');
  await expect(rate).toHaveText('Plus de 25 %');
  await expect(target).toHaveText('20 %');
  await expect(status).toHaveText('Au-dessus de l’objectif');
  await expect(scale).toBeHidden();
  await expect(page.locator('[data-facts]')).toContainText(
    'Inventaire non disponible',
  );
});
test('la comparaison SRU distingue une exemption, une entrée au dispositif et un inventaire manquant', async ({
  page,
}) => {
  const card = page.locator('[data-sru-result]');
  const status = card.locator('[data-sru-status]');
  const rate = card.locator('[data-sru-rate]');
  await page.goto(housing + '#commune=13039');
  await expect(rate).toHaveText('20,18 %');
  const place = page.locator('#commune-result-name');
  await expect(place).toBeInViewport();
  await expect(place).not.toBeFocused();
  await expect(status).toHaveText('Sous le seuil indiqué');
  await expect(card.locator('[data-sru-exemption]')).toBeVisible();
  await page.goto(housing + '#commune=40046');
  await expect(rate).toHaveText('Entrée au dispositif');
  await expect(status).toContainText('Hors du périmètre SRU');
  await expect(card.locator('[data-sru-scale]')).toBeHidden();
  await page.goto(housing + '#commune=92051');
  await expect(rate).toHaveText('Non renseigné');
  await expect(status).toHaveText('Comparaison indisponible');
  await expect(card.locator('[data-sru-scale]')).toBeHidden();
});
test('le volet d’intégration se place sous les chiffres sur ordinateur et sous le graphique sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/territoires/');
  const result = page.locator('.terrain-result');
  const facts = result.locator('[data-facts]');
  const exportPanel = result.locator('[data-local-figure]');
  const chart = exportPanel.locator('img');
  const disclosure = exportPanel.locator('summary');
  const code = exportPanel.getByRole('textbox', { name: 'HTML à copier' });
  await expect(chart).toBeVisible();

  await exportPanel.getByRole('link', { name: 'Télécharger le SVG' }).focus();
  await page.keyboard.press('Tab');
  await expect(disclosure).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(code).toBeVisible();

  const [desktopResult, desktopFacts, desktopChart, desktopDisclosure] =
    await Promise.all([
      result.boundingBox(),
      facts.boundingBox(),
      chart.boundingBox(),
      disclosure.boundingBox(),
    ]);
  expect(desktopChart!.x).toBeGreaterThan(
    desktopFacts!.x + desktopFacts!.width,
  );
  expect(desktopChart!.width).toBeGreaterThan(desktopFacts!.width);
  expect(desktopChart!.x + desktopChart!.width).toBeCloseTo(
    desktopResult!.x + desktopResult!.width,
    0,
  );
  expect(desktopDisclosure!.x).toBeCloseTo(desktopFacts!.x, 0);
  const gap = desktopDisclosure!.y - desktopFacts!.y - desktopFacts!.height;
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThanOrEqual(24);

  await page.setViewportSize({ width: 320, height: 800 });
  await expect(code).toBeVisible();
  const [mobileFacts, mobileChart, mobileDisclosure] = await Promise.all([
    facts.boundingBox(),
    chart.boundingBox(),
    disclosure.boundingBox(),
  ]);
  expect(mobileChart!.y).toBeGreaterThanOrEqual(
    mobileFacts!.y + mobileFacts!.height,
  );
  expect(mobileChart!.width).toBeCloseTo(mobileFacts!.width, 0);
  expect(mobileDisclosure!.y).toBeGreaterThanOrEqual(
    mobileChart!.y + mobileChart!.height,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
test('les valeurs des indicateurs communaux conservent leur unité et leur libellé sur une ligne', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/territoires/');
  const labels = page.locator('[data-facts] dd');
  const heights = await labels.evaluateAll((values) =>
    values
      .slice(0, 5)
      .map(
        (value) =>
          value.getBoundingClientRect().height /
          parseFloat(getComputedStyle(value).lineHeight),
      ),
  );
  expect(Math.max(...heights)).toBeLessThanOrEqual(1.05);
});
test('la carte départementale affiche la valeur, le palier et les données hors champ sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(health);
  const selector = page.getByRole('combobox', {
    name: 'Consulter un département',
  });
  const result = page.locator('#department-value');
  const activeBand = result.locator('.terrain-map-scale .is-active');
  await selector.selectOption('28');
  await expect(result.getByText('2,36', { exact: true })).toBeVisible();
  await expect(
    result.getByText('Accès faible · moins de 3', { exact: true }),
  ).toBeVisible();
  await expect(activeBand).toHaveText('< 3');
  expect((await result.boundingBox())!.y).toBeLessThan(
    (await page.locator('.terrain-map figure').boundingBox())!.y,
  );
  await selector.selectOption('974');
  await expect(result.getByText('5,44', { exact: true })).toBeVisible();
  await expect(
    result.getByText('Accès élevé · 5 ou plus', { exact: true }),
  ).toBeVisible();
  await expect(activeBand).toHaveText('≥ 5');
  await expect(page.locator('.terrain-map .selected-area')).toHaveAttribute(
    'id',
    'apl-dep-974',
  );
  await selector.selectOption('976');
  await expect(
    result.getByText('Hors du champ', { exact: false }),
  ).toBeVisible();
  await expect(result.locator('.terrain-map-scale')).toBeHidden();
  await selector.selectOption('');
  await expect(page.locator('.terrain-map .selected-area')).toHaveCount(0);
  await expect(result.locator('.terrain-map-value:visible')).toHaveCount(0);
});
test('la recherche communale actualise le chiffre et son palier sans débordement à 320 × 568', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(health);
  const lookup = page.locator('[data-territory="apl"]');
  const result = lookup.locator('[data-apl-result]');
  const score = result.locator('[data-apl-number]');
  const category = result.locator('[data-apl-class]');
  await expect(score).toHaveText('5,50');
  await expect(category).toHaveText('Accès élevé · 5 ou plus');
  await expect(lookup.locator('[data-apl-territory]')).toContainText(
    'Moyenne des arrondissements',
  );
  const input = page.getByRole('searchbox', {
    name: 'Nom de commune ou code Insee',
  });
  const find = async (code: string) => {
    await input.fill(code);
    await input.press('Enter');
    await expect(page).toHaveURL(new RegExp('#commune=' + code + '$'));
  };
  await find('28085');
  await expect(lookup.locator('[data-place]')).toContainText('Chartres');
  await expect(lookup.locator('[data-place]')).toBeFocused();
  await expect(score).toHaveText('2,53');
  await expect(category).toHaveText('Accès faible · moins de 3');
  await expect(result.locator('.terrain-map-reference')).toHaveText(
    'Moyenne nationale en 2024 3,3',
  );
  await lookup.evaluate((element) =>
    element.scrollIntoView({ block: 'start' }),
  );
  expect(
    (await result.boundingBox())!.y + (await result.boundingBox())!.height,
  ).toBeLessThanOrEqual(
    (await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .boundingBox())!.y,
  );
  await find('10255');
  await expect(score).toHaveText('2,995');
  await expect(category).toHaveText('Accès faible · moins de 3');
  await find('01019');
  await expect(score).toHaveText('0,00');
  await expect(category).toHaveText('Accès faible · moins de 3');
  await find('97611');
  await expect(lookup.locator('[data-apl-unavailable]')).toBeVisible();
  await expect(result).toBeHidden();
  await expect(page.locator('#candidat-mikolajczak')).toContainText(
    'Habitants, professionnels et élus seraient consultés pour définir les besoins prioritaires.',
  );
  await expect(page.locator('#candidat-tondelier')).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
test('le résultat communal se partage et conserve un lien sélectionnable si le presse-papiers échoue', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(address: string) {
          const root = document.documentElement;
          if (root.dataset.rejectCopy === 'true') throw new Error('Refus');
          root.dataset.copiedCommune = address;
        },
      },
    });
  });
  await page.goto(health);
  const lookup = page.locator('#donnees-communales');
  const input = lookup.getByRole('searchbox');
  await input.fill('28085');
  await input.press('Enter');
  const place = lookup.locator('[data-place]');
  await expect(place).toContainText('Chartres');
  const share = lookup.getByRole('button', { name: 'Copier le lien' });
  const url = new URL(health + '#commune=28085', page.url()).href;
  await share.click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-copied-commune',
    url,
  );
  await expect(lookup.locator('[data-share-status]')).toHaveText('Lien copié.');
  await page.evaluate(() => {
    document.documentElement.dataset.rejectCopy = 'true';
  });
  await share.click();
  const fallback = lookup.getByLabel('Lien de la commune');
  await expect(fallback).toHaveValue(url);
  await expect(fallback).toBeFocused();
  await page.goBack();
  await expect(place).toContainText('Paris');
  await expect(place).not.toBeFocused();
  await expect(fallback).toBeHidden();
});
test('les exemples, la carte et les liens vers les fichiers restent disponibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
  });
  try {
    const page = await context.newPage();
    await page.goto(housing);
    await expect(page.locator('[data-facts]')).toContainText('276');
    await expect(page.locator('[data-sru-rate]')).toHaveText('23,21 %');
    await expect(
      page.getByRole('link', { name: /Consulter toutes les communes/ }),
    ).toBeVisible();
    await page.goto(health);
    await expect(page.locator('.terrain-map figure > svg')).toBeVisible();
    await expect(page.locator('table tbody tr')).toHaveCount(101);
    await expect(
      page.locator('[data-territory="apl"] [data-apl-number]'),
    ).toHaveText('5,50');
    await page.goto('/questions/fiscalite-csg-salaires/');
    await expect(
      page.getByText('180,78', { exact: false }).first(),
    ).toBeVisible();
    await expect(page.locator('#integrer summary').first()).toBeVisible();
  } finally {
    await context.close();
  }
});
