import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { testOrigin } from './origin';
import votes from '../../src/data/legislative-votes.json' with { type: 'json' };
import { studioCreditHeight } from '../../src/lib/studio-rights';

test('le catalogue documentaire expose chaque choix du Studio et les sources de ses cartes', async ({
  page,
  request,
}) => {
  const result = await request.get('/api/documentation/graphiques.json');
  expect(result.ok()).toBe(true);
  const { items } = await result.json();
  await page.goto('/studio/');
  await ready(page);
  const families = await page
    .locator('#studio-family option')
    .evaluateAll((options) =>
      options.map((option) => (option as HTMLOptionElement).value),
    );
  const values: string[] = [];
  for (const family of families) {
    await page.locator('#studio-family').selectOption(family);
    values.push(
      ...(await page.locator('#studio-item option').evaluateAll((options) =>
        options
          .filter((option) => !(option as HTMLOptionElement).dataset.poll)
          .map((option) => (option as HTMLOptionElement).value)
          .filter(Boolean),
      )),
    );
  }
  const exposed = items.map((item: { studio: string }) =>
    new URL(item.studio).hash.slice(1),
  );
  expect([...new Set(exposed)].sort()).toEqual([...new Set(values)].sort());
  const map = items.find(
    (item: { famille: string }) => item.famille === 'Accès aux soins',
  );
  expect(map.sources.length).toBeGreaterThan(0);
  expect((await request.get(new URL(map.donnees).pathname)).ok()).toBe(true);
});

test('les archives de sondage sont filtrables et gardent les seuils publiés', async ({
  page,
  request,
}) => {
  const { polls } = await (await request.get('/data/enquetes.json')).json();
  const records = polls.filter(
    (p: { historicalImport?: boolean }) => p.historicalImport,
  );
  const id = 'opinionway-commission-10333-p12';
  expect(records.some((p: { id: string }) => p.id === id)).toBe(true);
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/studio/#sondages-archives');
  await expect(page.locator('#studio-family')).toHaveValue('sondages-archives');
  await expect(page.locator('#studio-item option[data-poll]')).toHaveCount(
    records.length,
  );
  await page.locator('#studio-family').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Institut', { exact: true })).toBeFocused();
  await page.getByLabel('Institut', { exact: true }).selectOption('OpinionWay');
  await expect(page.locator('#studio-item option[data-poll]')).toHaveCount(
    records.filter((p: { institute: string }) => p.institute === 'OpinionWay')
      .length,
  );
  await page.locator('#studio-item').selectOption('sondages-archives-' + id);
  await ready(page);
  await expect(page.locator('#studio-title')).toContainText('OpinionWay');
  await expect(page.locator('#studio-sources a').first()).toHaveAttribute(
    'href',
    /^https:\/\/.+#page=12$/,
  );
  await expect(
    page.locator('#studio-mode option[value="actualisee"]'),
  ).toBeDisabled();
  await expect(page.locator('#studio-code')).toHaveValue(
    /data:image\/svg\+xml;base64,/,
  );
  await page.getByText('Lire les données en tableau').click();
  await expect(
    page
      .locator('#studio-table tr')
      .filter({ hasText: 'Nathalie Arthaud' })
      .locator('td')
      .nth(1),
  ).toHaveText('Non renseigné');
  await expect(
    page
      .locator('#studio-table tr')
      .filter({ hasText: 'Nathalie Arthaud' })
      .locator('td')
      .nth(2),
  ).toHaveText('1');
  await page.getByText('Télécharger l’édition').scrollIntoViewIfNeeded();
  const wait = page.waitForEvent('download');
  await page.getByRole('button', { name: 'SVG', exact: true }).click();
  const download = await wait;
  const svg = await readFile((await download.path())!, 'utf8');
  expect(svg).toContain('Moins de 1 %');
  expect(svg).toContain('CC BY 4.0');
  const localEdition = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    return JSON.parse(doc.querySelector('metadata#studio-data')!.textContent!);
  }, svg);
  expect(localEdition.id).toBe('sondages-archives-' + id);
  expect(
    localEdition.rows
      .find(([name]: string[]) => name === 'Nathalie Arthaud')
      .slice(1, 3),
  ).toEqual([null, 1]);
  expect(localEdition.graphic.sources[0].url).toMatch(/^https:\/\/.+#page=12$/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(376);
  await page.reload();
  await ready(page);
  await expect(page.locator('#studio-item')).toHaveValue(
    'sondages-archives-' + id,
  );
});

async function drawingData(page: Page, id: string) {
  const response = await page.request.get('/graphiques/studio/' + id + '.svg');
  expect(response.ok()).toBeTruthy();
  return page.evaluate(
    (body) => {
      const doc = new DOMParser().parseFromString(body, 'image/svg+xml');
      const data = JSON.parse(
        doc.querySelector('metadata#studio-data')!.textContent!,
      );
      return {
        rows: data.rows as (string | number | null)[][],
        alt: String(data.graphic.alt),
        text: doc.documentElement.textContent!,
      };
    },
    await response.text(),
  );
}

async function ready(page: Page) {
  await expect(page.locator('#studio-code')).toHaveValue(/<figure>/);
  await expect(page.locator('#studio-img')).toHaveAttribute(
    'src',
    /^data:image\/svg\+xml;base64,/,
  );
}

test('le Studio distingue le code autonome, la série dynamique et l’archive conservée', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const { items, politiqueConservation } = await (
    await request.get('/api/documentation/graphiques.json')
  ).json();
  const csg = items.find((item: { id: string }) => item.id === 'csg');
  const retirement = items.find((item: { id: string }) =>
    item.id.startsWith('retraite-'),
  );
  expect(new URL(politiqueConservation).hash).toBe('#conservation');
  await page.goto('/studio/#fiscalite-csg');
  await ready(page);
  await page.getByText('Intégrer le graphique', { exact: true }).click();
  const mode = page.getByLabel('Mode d’intégration');
  const code = page.getByLabel('Code à intégrer');
  const note = page.locator('#studio-mode-note');
  const archived = page.getByRole('link', { name: 'Ouvrir le SVG archivé' });
  const archivePanel = page.getByText('Édition archivée', { exact: true });
  await expect(code).toHaveValue(/data:image\/svg\+xml;base64,/);
  await expect(note).toContainText('hors connexion');
  await mode.selectOption('actualisee');
  await expect(code).toHaveValue(
    /https:\/\/polradar\.fr\/graphiques\/csg\.svg/,
  );
  const liveSvg = await request.get('/graphiques/csg.svg');
  expect(liveSvg.ok()).toBe(true);
  expect(await liveSvg.text()).toContain('id="studio-watermark"');
  const { data: pixels, info } = await sharp(await liveSvg.body())
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alpha = (x: number, y: number) =>
    pixels[(y * info.width + x) * info.channels + info.channels - 1];
  // The graph meets the footer on both sides, with rounded outer corners.
  const seam = info.height - studioCreditHeight - 2;
  expect(alpha(1, seam)).toBe(255);
  expect(alpha(info.width - 2, seam)).toBe(255);
  expect(alpha(1, info.height - 1)).toBe(0);
  expect(alpha(info.width - 2, info.height - 1)).toBe(0);
  await expect(note).toContainText('Les données et la date évoluent');
  await archivePanel.click();
  if (csg.conservation === 'archivee') {
    await expect(archived).toHaveAttribute('href', new URL(csg.fige).pathname);
  } else {
    expect(csg.conservation).toBe('edition-courante');
    await expect(archived).toHaveCount(0);
    await expect(page.locator('#studio-archive-note')).toContainText(
      'téléchargez le SVG ou le HTML autonome',
    );
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);

  await page.goto('/studio/' + new URL(retirement.studio).hash);
  await expect(page.locator('#studio-item')).toHaveValue(
    new URL(retirement.studio).hash.slice(1),
  );
  const archiveDetails = page.locator('details').filter({ has: archivePanel });
  if (
    !(await archiveDetails.evaluate(
      (details: HTMLDetailsElement) => details.open,
    ))
  )
    await archivePanel.click();
  await expect(archived).toHaveAttribute(
    'href',
    new URL(retirement.fige).pathname,
  );
  expect(retirement.conservation).toBe('archivee');
  const response = await request.get(new URL(retirement.fige).pathname);
  expect(response.ok()).toBe(true);
  expect(
    createHash('sha256')
      .update(await response.body())
      .digest('hex'),
  ).toBe(retirement.editionFigee.sha256);
  await page.getByRole('link', { name: 'Politique de conservation' }).click();
  await expect(page).toHaveURL('/studio/catalogue/#conservation');
  await expect(page.locator('#conservation')).toContainText('128 SVG');
});

test('un export PNG reste disponible après le SVG si la conversion tarde', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, ...args) {
      document.addEventListener(
        'reprendre-conversion',
        () => encode.call(this, callback, ...args),
        { once: true },
      );
    };
  });
  const files: string[] = [];
  page.on('download', (file) => files.push(file.suggestedFilename()));
  await page.goto('/studio/#scrutins-an16-1240');
  await ready(page);
  const take = async (format: string) => {
    const pending = page.waitForEvent('download', { timeout: 5000 });
    await page
      .getByRole('button', { name: format, exact: true })
      .press('Enter');
    return pending;
  };
  const svg = await take('SVG');
  const png = await take('PNG');
  expect(png.suggestedFilename()).toBe(
    svg.suggestedFilename().replace(/\.svg$/, '.png'),
  );
  const dimensions = await page
    .locator('#studio-img')
    .evaluate((node: HTMLImageElement) => [
      node.naturalWidth,
      node.naturalHeight,
    ]);
  const bytes = await readFile(await png.path());
  const meta = await sharp(bytes).metadata();
  expect([meta.format, meta.width, meta.height]).toEqual([
    'png',
    ...dimensions,
  ]);
  await page.evaluate(() =>
    document.dispatchEvent(new Event('reprendre-conversion')),
  );
  await take('CSV');
  await expect(page.locator('#studio-status')).toHaveText('Fichier CSV prêt.');
  expect(files.map((file) => file.split('.').at(-1))).toEqual([
    'svg',
    'png',
    'csv',
  ]);
});

test('les éditions du Studio gardent leurs chiffres, leurs sources et leurs dimensions', async ({
  page,
  context,
}) => {
  const outbound: string[] = [];
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== testOrigin)
      outbound.push(r.url());
  });
  await page.goto('/studio/#scrutins-an16-1240');
  await ready(page);
  await expect(page.locator('#studio-sources a').first()).toHaveAttribute(
    'href',
    /^https:\/\/.*assemblee-nationale.fr\//,
  );
  const record = votes.ballots.find((b) => b.id === 'an16-1240')!;
  expect(record.tally.against).toBeNull();
  expect(record.tally.abstained).toBeNull();
  await page.getByText('Lire les données en tableau').click();
  await expect(
    page.locator('#studio-table tr').filter({ hasText: 'Contre' }),
  ).toContainText('Non renseigné');
  await page.locator('#studio-shape').selectOption('carre');
  await page.locator('#studio-width').selectOption('640');
  await expect(page.locator('#studio-img')).toHaveAttribute('height', '640');
  const grab = async (name: string) => {
    const waiting = page.waitForEvent('download');
    await page.getByRole('button', { name, exact: true }).click();
    const d = await waiting;
    return readFile((await d.path())!);
  };
  const svg = (await grab('SVG')).toString();
  expect(svg).toContain('viewBox');
  expect(svg).toContain('Non publié');
  expect(svg).toContain('CC BY 4.0');
  expect(svg).toContain('data-studio-pictogram="scrutins" aria-hidden="true"');
  expect(svg).toContain('id="studio-watermark" aria-hidden="true"');
  expect(svg).toContain('font-weight="530"');
  expect(svg).not.toContain('font-weight="650"');
  expect(svg).toContain(record.source.url);
  expect(svg).toContain('width="640"');
  expect(svg).not.toContain('<script');
  const png = await grab('PNG');
  expect(png.subarray(1, 4).toString()).toBe('PNG');
  expect(png.readUInt32BE(16)).toBe(640);
  expect(png.readUInt32BE(20)).toBe(640);
  const csv = (await grab('CSV')).toString();
  expect(csv).toContain('"Contre";""');
  expect(csv).toContain(record.source.url);
  expect(csv).toContain('278');
  await page.locator('#studio-mode').selectOption('actualisee');
  await expect(page.locator('#studio-code')).toHaveValue(
    /https:\/\/polradar.fr\/graphiques\/studio\/scrutins-an16-1240.svg/,
  );
  const html = (await grab('HTML autonome')).toString();
  expect(html).toContain('data:image/svg+xml;base64,');
  expect(html).not.toContain('<script');
  expect(html).toContain(record.source.url);
  expect(html).toContain('creativecommons.org/licenses/by/4.0/');
  expect(csv).toContain('polradar.fr/licences/');
  const preview = await context.newPage();
  await context.setOffline(true);
  await preview.setContent(html);
  await expect
    .poll(() =>
      preview
        .locator('img')
        .evaluate((im) => (im as HTMLImageElement).naturalWidth),
    )
    .toBe(640);
  const autonomousImage = await preview.locator('img').getAttribute('src');
  expect(
    Buffer.from(autonomousImage!.split(',')[1], 'base64').toString('utf8'),
  ).toContain('id="studio-watermark"');
  expect(outbound).toEqual([]);
});
test('toutes les familles du Studio produisent une figure et des références sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 780 });
  await page.goto('/studio/');
  await ready(page);
  const families = await page
    .locator('#studio-family option')
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(families).toEqual(
    expect.arrayContaining([
      'economie',
      'retraites',
      'sondages',
      'fiscalite',
      'budgets',
      'scrutins',
      'evolution',
      'arcom',
      'marches',
      'soins',
      'logement',
      'elections',
    ]),
  );
  for (const f of families) {
    await page.locator('#studio-family').selectOption(f);
    const id = await page
      .locator('#studio-item option')
      .evaluateAll((options) =>
        options.map((o) => (o as HTMLOptionElement).value).find(Boolean)!,
      );
    await page.locator('#studio-item').selectOption(id);
    await ready(page);
    const imageSrc = await page.locator('#studio-img').getAttribute('src');
    const svg = Buffer.from(imageSrc!.split(',')[1], 'base64').toString('utf8');
    const pictograms = await page.evaluate((source) => {
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
      return [...doc.querySelectorAll('[data-studio-pictogram]')].map(
        (icon) => ({
          family: icon.getAttribute('data-studio-pictogram'),
          hidden: icon.getAttribute('aria-hidden'),
        }),
      );
    }, svg);
    if (f === 'radar' && id.startsWith('radar-paire-')) {
      expect(svg).toContain('data-studio-logo="polradar" aria-hidden="true"');
    } else {
      expect(pictograms).toEqual([
        { family: f === 'sondages-archives' ? 'sondages' : f, hidden: 'true' },
      ]);
    }
    await expect(page.locator('#studio-sources a').first()).toHaveAttribute(
      'href',
      /https:/,
    );
    await expect(page.locator('#studio-status')).toBeEmpty();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(376);
  }
});
test('les compositions illustrées gardent les titres et les chiffres dans leur zone de lecture', async ({
  page,
}) => {
  for (const [id, illustration] of [
    ['budgets-ruffin-fonds-communs-europe', 'logiciels'],
    ['budgets-lisnard-economies', 'comptes'],
    ['evolution-melenchon-smic', 'comptes'],
  ]) {
    const response = await page.goto('/graphiques/studio/' + id + '.svg');
    expect(response?.ok()).toBe(true);
    const art = page.locator('[data-illustration]');
    await expect(art).toHaveAttribute('data-illustration', illustration);
    const overlaps = await page.evaluate(() => {
      const root = document.documentElement as unknown as SVGSVGElement;
      const frame = root.getBoundingClientRect();
      const figure = root
        .querySelector<SVGGElement>('[data-illustration]')!
        .getBoundingClientRect();
      const labels = [...root.querySelectorAll('text')];
      return labels.flatMap((label, index) => {
        const box = label.getBoundingClientRect();
        const collides = (other: DOMRect) =>
          Math.min(box.right, other.right) - Math.max(box.left, other.left) >
            0.6 &&
          Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top) >
            0.6;
        return box.left < frame.left - 0.6 ||
          box.right > frame.right + 0.6 ||
          box.top < frame.top - 0.6 ||
          box.bottom > frame.bottom + 0.6 ||
          collides(figure) ||
          labels
            .slice(index + 1)
            .some((other) => collides(other.getBoundingClientRect()))
          ? [label.textContent]
          : [];
      });
    });
    expect(overlaps, id).toEqual([]);
  }
});

test('l’aperçu mobile garde sa position pendant le chargement du Studio', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route('**/_astro/**', async (route) => {
    if (route.request().resourceType() === 'script') await scriptsReady;
    await route.continue();
  });
  const image = page.locator('#studio-img');
  const controls = page.locator('#studio-controls');
  let top: number;
  try {
    await page.goto('/studio/', { waitUntil: 'commit' });
    await expect(controls).toHaveAttribute('inert', '');
    await expect(controls).toBeVisible();
    await expect(image).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    top = (await image.boundingBox())!.y;
  } finally {
    releaseScripts();
  }
  await ready(page);
  await expect(controls).not.toHaveAttribute('inert', '');
  expect(Math.abs((await image.boundingBox())!.y - top)).toBeLessThan(2);
});

test('le Studio conserve son catalogue de SVG sans JavaScript', async ({
  browser,
  request,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto(testOrigin + '/studio/');
    await expect(page.locator('#studio-controls')).toBeHidden();
    await expect(page.locator('#studio-img')).toBeVisible();
    await page
      .getByRole('link', { name: 'Catalogue des graphiques et des sources' })
      .click();
    const menu = page.locator('.studio-noscript details').filter({
      has: page.locator('summary').filter({ hasText: 'Votes parlementaires' }),
    });
    await menu.locator('summary').click();
    const asset = await menu
      .locator('a[download]')
      .first()
      .getAttribute('href');
    const response = await request.get(asset!);
    expect(response.ok()).toBeTruthy();
    expect(await response.text()).toContain('<svg');
  } finally {
    await context.close();
  }
});

test('les cartes relient la méthode, les sources et le dénominateur du département', async ({
  page,
}) => {
  const round = await drawingData(page, 'elections-participation-2022-tour-2');
  const paris = round.rows.find((row) => row[0] === '75')!;
  expect(paris[3]).toBe(1368623);
  expect(paris[4]).toBe(1014129);
  expect(paris[5]).toBeCloseTo((1014129 / 1368623) * 100, 8);
  const care = await drawingData(page, 'soins-generalistes');
  expect(care.rows.find((r) => r[0] === '976')![2]).toBeNull();
  expect(care.text).toContain('Indisponible ou hors champ');
  const housing = await drawingData(page, 'logement-deficit-sru');
  for (const p of housing.rows) {
    expect(p[3]).toBeLessThanOrEqual(Number(p[2]));
    expect(p[4]).toBeLessThanOrEqual(Number(p[3]));
    if (!p[3]) expect(p[5]).toBeNull();
    else expect(p[5]).toBeCloseTo((100 * Number(p[4])) / Number(p[3]), 8);
  }
});

test('la fenêtre économique conserve les valeurs et drapeaux Eurostat de la série complète', async ({
  page,
  request,
}) => {
  const original = await (
    await request.get('/studio/donnees/economie-inflation.json')
  ).json();
  const recent = await drawingData(page, 'economie-inflation-periode-recente');
  expect(recent.rows.length).toBeLessThanOrEqual(12);
  expect(recent.rows.length).toBeGreaterThan(0);
  expect(recent.rows).toEqual(original.rows.slice(-recent.rows.length));
  expect(recent.alt).toContain('12 derniers mois');
});
test('un dossier conserve la sélection précise du graphique du Studio', async ({
  page,
}) => {
  await page.goto('/studio/#economie-inflation');
  const add = page.locator('.studio-save').getByRole('button', {
    name: 'Ajouter ce graphique à un dossier',
  });
  await add.click();
  await page
    .getByLabel('Nom du nouveau dossier')
    .fill('Graphiques de conjoncture');
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Référence enregistrée');
  await page.getByRole('button', { name: 'Fermer' }).click();

  await page.goto('/studio/#economie-inflation-periode-recente');
  await add.click();
  await page
    .getByLabel('Dossier', { exact: true })
    .selectOption({ label: 'Graphiques de conjoncture' });
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Référence enregistrée');
  await page.getByRole('link', { name: 'Mes dossiers', exact: true }).click();
  const links = page.locator('#investigation-references a');
  await expect(links).toHaveCount(2);
  await expect(links.nth(0)).toHaveAttribute(
    'href',
    '/studio/#economie-inflation',
  );
  await expect(links.nth(1)).toHaveAttribute(
    'href',
    '/studio/#economie-inflation-periode-recente',
  );
  await links.nth(1).click();
  await expect(page.locator('#studio-item')).toHaveValue(
    'economie-inflation-periode-recente',
  );
  await expect(page.locator('#studio-sources a').first()).toBeVisible();
});

test('un graphique indisponible ne peut pas être enregistré comme référence', async ({
  page,
}) => {
  await page.route('**/studio/donnees/economie-inflation.json', (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.goto('/studio/#economie-inflation');
  await expect(page.locator('#studio-status')).toContainText(
    'Ce graphique est indisponible',
  );
  await expect(page.locator('#investigation-open')).toBeDisabled();
});

test('les cartes Radar recomposent les formats et exportent strictement la sélection affichée', async ({
  page,
  request,
  context,
}) => {
  const id = '4ab0564ec5f5b45dc92d5650';
  const base = await (await request.get('/api/radar/v1.json')).json();
  const pair = base.pairs.find(
    (row: { id: string }) => row.id === 'paire-' + id,
  );
  expect(pair).toBeDefined();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/studio/#radar-paire-' + id);
  await ready(page);
  const image = page.locator('#studio-img');
  const pages = page.locator('#studio-card');
  const format = page.locator('#studio-shape');
  const archive = page.locator('#studio-archive-link');
  await expect(archive).toHaveAttribute('href', /^\/graphiques\/editions\//);
  await expect(
    page.locator('#studio-mode option[value="actualisee"]'),
  ).toBeDisabled();
  await expect(page.locator('#studio-mode-note')).toContainText(
    'format et la carte affichés',
  );

  const readImage = () =>
    image.evaluate((img: HTMLImageElement) => {
      const src = img.getAttribute('src')!;
      const svg = new TextDecoder().decode(
        Uint8Array.from(atob(src.split(',')[1]), (c) => c.charCodeAt(0)),
      );
      const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
      const card = document.documentElement;
      const metadata = JSON.parse(
        card.querySelector('metadata#studio-data')!.textContent!,
      );
      return {
        svg,
        src,
        metadata,
        card: card.getAttribute('data-card'),
        viewBox: card.getAttribute('viewBox'),
        rows: [...card.querySelectorAll('[data-candidate]')].map((row) => ({
          name: row.getAttribute('data-candidate'),
          readings: [...row.querySelectorAll('[data-reading]')].map(
            (reading) => [
              reading.getAttribute('data-reading'),
              reading.textContent,
              Number(reading.getAttribute('font-size')),
            ],
          ),
        })),
      };
    });

  for (const [mode, height, viewBox] of [
    ['horizontal', 540, '0 0 448 252'],
    ['carre', 960, '0 0 448 448'],
    ['vertical', 1200, '0 0 448 560'],
  ] as const) {
    await format.selectOption(mode);
    await expect(image).toHaveAttribute('height', String(height));
    const total = await pages.locator('option').count();
    expect(total).toBeGreaterThan(1);
    const names = new Set<string>();
    for (let index = 0; index < total; index++) {
      await pages.selectOption(String(index));
      const button = page.getByRole('button', {
        name: `SVG de la carte ${index + 1} sur ${total}`,
        exact: true,
      });
      await expect(button).toBeEnabled();
      const visual = await readImage();
      expect(visual.viewBox).toBe(viewBox);
      expect(visual.metadata.carte).toEqual({ index: index + 1, count: total });
      const documentSource = visual.metadata.graphic.sources;
      expect(
        documentSource.some(
          (source: { url: string }) => source.url === pair.protocolUrl,
        ),
      ).toBe(true);
      for (const row of visual.rows) {
        expect(names.has(row.name!)).toBe(false);
        names.add(row.name!);
        for (const [side, value, size] of row.readings) {
          expect(size).toBeGreaterThanOrEqual(12);
          const expected = pair.results.find(
            ({ name }: { name: string }) => name === row.name,
          );
          const datum =
            side === 'A'
              ? expected.a
              : side === 'B'
                ? expected.b
                : expected.delta;
          if (datum === null)
            expect(value).toMatch(/non (testé|publié|calculé)|n\. c\.|</i);
          else
            expect(value).toContain(
              String(datum).replace('.', ',').replace('-', '−'),
            );
        }
      }
      if (mode === 'horizontal' && index === 1) {
        const getDownload = async (label: string) => {
          const pending = page.waitForEvent('download');
          await page.getByRole('button', { name: label, exact: true }).click();
          const download = await pending;
          expect(download.suggestedFilename()).toContain('horizontal-carte-2.');
          return readFile((await download.path())!);
        };
        expect(
          (await getDownload(`SVG de la carte 2 sur ${total}`)).toString(),
        ).toBe(visual.svg);
        const png = await getDownload(`PNG de la carte 2 sur ${total}`);
        expect(await sharp(png).metadata()).toMatchObject({
          width: 960,
          height: 540,
        });
        const html = (
          await getDownload(`HTML autonome de la carte 2 sur ${total}`)
        ).toString();
        expect(html).toContain(visual.src);
        const offline = await context.newPage();
        await context.setOffline(true);
        await offline.setContent(html);
        await expect
          .poll(() =>
            offline
              .locator('img')
              .evaluate((im: HTMLImageElement) => im.naturalHeight),
          )
          .toBe(540);
        await offline.close();
        await context.setOffline(false);
      }
    }
    expect([...names].sort()).toEqual(
      pair.results.map(({ name }: { name: string }) => name).sort(),
    );
  }

  const pending = await page.evaluate(() => {
    const node = document.querySelector<HTMLSelectElement>('#studio-shape')!;
    node.value = 'horizontal';
    node.dispatchEvent(new Event('change'));
    return {
      disabled: [
        ...document.querySelectorAll<HTMLButtonElement>(
          '#studio-formats button, #studio-copy',
        ),
      ].every((button) => button.disabled),
      code: document.querySelector<HTMLTextAreaElement>('#studio-code')!.value,
    };
  });
  expect(pending).toEqual({ disabled: true, code: '' });
  await expect(image).toHaveAttribute('height', '540');
  await page.getByText('Lire les données en tableau', { exact: true }).click();
  for (const datum of pair.results) {
    await expect(
      page.locator('#studio-table tbody tr').filter({ hasText: datum.name }),
    ).toBeVisible();
  }
  for (const viewport of [320, 390, 768, 1280, 1440]) {
    await page.setViewportSize({ width: viewport, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(viewport);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const enlarge = page.getByRole('button', { name: 'Agrandir le graphique' });
  await enlarge.focus();
  await expect(enlarge).toBeFocused();
  await page.keyboard.press('Enter');
  const close = page.getByRole('button', { name: 'Fermer' });
  await expect(close).toBeFocused();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Tab');
  const enlarged = page.getByRole('region', {
    name: 'Graphique agrandi défilant',
  });
  await expect(enlarged).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect
    .poll(() => enlarged.evaluate((region) => region.scrollLeft))
    .toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(enlarge).toBeFocused();
});
