import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const snapshotDay = new Date('2026-11-22T19:55:00Z');
const sharedMeeting =
  '/suivi/#changement=2026-11-22:agenda-063cb7900107-kazib-paris-1121';

test('un autre site affiche les deux codes HTML sans JavaScript, sans référent et sans débordement', async ({
  browser,
  baseURL,
  request,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 760 },
  });
  const page = await context.newPage();
  await page.goto(new URL('/comparer/retraites/1966/', baseURL).href);
  await page.locator('#integrer > summary').click();
  const actualisee = await page.locator('#code-actualisee').inputValue();
  const frozenMode = page.getByText('Version figée', { exact: true });
  await frozenMode.focus();
  await page.keyboard.press('Enter');
  const figee = await page.locator('#code-figee').inputValue();
  const archivedPath = await page
    .getByRole('link', { name: 'Télécharger cette édition' })
    .getAttribute('href');
  const fetched: { url: string; referrer: string | undefined; body: Buffer }[] =
    [];
  await context.route(
    'https://polradar.fr/graphiques/retraites/**',
    async (route) => {
      const url = route.request().url(),
        headers = await route.request().allHeaders();
      const result = await request.get(
        new URL(new URL(url).pathname, baseURL).href,
      );
      expect(result.status()).toBe(200);
      const body = await result.body();
      fetched.push({ url, referrer: headers.referer, body });
      await route.fulfill({ contentType: 'image/svg+xml', body });
    },
  );
  const external = await context.newPage(),
    requests: string[] = [];
  external.on('request', (r) => requests.push(r.url()));
  for (const [name, snippet] of [
    ['actualisee', actualisee],
    ['figee', figee],
  ]) {
    const article = 'https://publication.example/' + name;
    await context.route(article, (route) =>
      route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body:
          '<!doctype html><html lang="fr"><meta name="viewport" content="width=device-width"><title>Article</title><main>' +
          snippet +
          '</main></html>',
      }),
    );
    await external.goto(article);
    const image = external.locator('img');
    await expect(image).toHaveJSProperty('naturalWidth', 480);
    expect((await image.boundingBox())!.width).toBeLessThanOrEqual(320);
    expect(
      await external.locator('html').evaluate((el) => el.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await expect(image).toHaveAttribute('referrerpolicy', 'no-referrer');
    const codeLinks = external.locator('figure a');
    expect(await codeLinks.count()).toBeGreaterThan(0);
    await expect(codeLinks.first()).toHaveAttribute('rel', 'noreferrer');
    expect(await external.locator('script,iframe').count()).toBe(0);
  }
  const [live, fixed] = fetched;
  expect(
    requests.filter((url) => !url.startsWith('https://publication.example/')),
  ).toEqual([live.url, fixed.url]);
  expect(live.url).toBe('https://polradar.fr/graphiques/retraites/1966.svg');
  expect(new URL(fixed.url).pathname).toBe(archivedPath);
  expect(new URL(fixed.url).pathname).toContain(
    '/editions/' +
      createHash('sha256').update(fixed.body).digest('hex') +
      '.svg',
  );
  expect(live.body.equals(fixed.body)).toBe(false);
  const metadata = await page.evaluate((source) => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
    return JSON.parse(
      doc.querySelector('metadata#polradar-edition')!.textContent!,
    );
  }, fixed.body.toString());
  expect(metadata.editionOn).toBe('2026-11-19');
  expect(metadata.legal.reviewedOn).toBe('2026-11-19');
  expect(metadata.panels[0].rows[0].text).toBe('63 ans et 3 mois');
  expect(figee).toContain('/mesures/retailleau-retraites-1/#version-2');
  const result = await request.get('/api/documentation/graphiques.json');
  expect(result.ok()).toBe(true);
  const { items } = await result.json();
  const documented = items.find(
    (item: { id: string }) => item.id === 'retraite-1966',
  );
  expect(documented.fige).toBe(fixed.url);
  expect(documented.dateLabel).toBe('19 novembre 2026');
  expect(documented.editionFigee.sourceCommit).toBe(metadata.sourceCommit);
  expect(documented.description).toBe(metadata.summary);
  expect(documented.programmes).toEqual(metadata.programmes);
  expect(documented.sources).toEqual(metadata.legal.sources);
  expect(fetched.map((r) => r.referrer)).toEqual([undefined, undefined]);
  expect(await context.cookies()).toEqual([]);
  await context.close();
});

test('le code affiché par le lien d’intégration se copie tel quel', async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: baseURL!,
  });
  await page.goto('/comparer/retraites/');
  await page.getByRole('link', { name: 'Intégrer le graphique' }).click();
  const input = page.locator('#code-actualisee');
  await expect(input).toBeVisible();
  await page.getByRole('button', { name: 'Copier le code' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    await input.inputValue(),
  );
  await expect(page.locator('.embed-feedback')).toHaveText('Code HTML copié.');
});

test('le suivi part sans candidat, affiche un vrai changement et partage ses sources sans transmettre les préférences', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.clock.setFixedTime(snapshotDay);
  const shardQueries: string[] = [];
  let corpusDownloads = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname === '/api/corpus.json') corpusDownloads++;
    if (new URL(r.url()).pathname.startsWith('/api/suivi/'))
      shardQueries.push(r.url());
  });
  await page.goto('/suivi/');
  await expect(page.locator('#since-all')).toBeVisible();
  await expect(page.locator('#since-cards article')).toHaveCount(0);
  await expect(
    page.locator('[data-follow-kind][aria-pressed=true]'),
  ).toHaveCount(0);
  expect(shardQueries).toEqual([]);
  expect(corpusDownloads).toBe(0);
  expect(
    await page.evaluate(() => localStorage.getItem('polradar.follow.v1')),
  ).toBeNull();
  await expect(
    page.getByRole('link', { name: 'Journal public des mises à jour' }),
  ).toBeVisible();
  await page.getByLabel('Rechercher un candidat').fill('kazib');
  await page.locator('[data-follow-id=kazib]').click();
  const entry = page
    .locator('#since-cards article')
    .filter({ hasText: 'Rendez-vous modifié' })
    .first();
  await expect(entry.locator('.change-before dd')).toHaveText('Annoncé');
  await expect(entry.locator('.change-after dd')).toHaveText('Tenu');
  const shared = await entry
    .getByRole('link', { name: /Lien permanent/ })
    .getAttribute('href');
  expect(shared).toBe(sharedMeeting);
  expect(
    shardQueries.every(
      (url) =>
        /^\/api\/suivi\/\d{4}-\d{2}-\d{2}\.json$/.test(new URL(url).pathname) &&
        !new URL(url).search,
    ),
  ).toBe(true);
  const clean = await browser.newContext({
    viewport: { width: 360, height: 800 },
  });
  const recipient = await clean.newPage();
  await recipient.goto(new URL(shared!, baseURL).href);
  await expect(recipient.locator('#since-status')).toHaveText(
    'Changement partagé.',
  );
  await expect(recipient.locator('#since-cards article')).toHaveCount(1);
  await recipient.locator('.change-before summary').click();
  await recipient.locator('.change-after summary').click();
  await expect(recipient.locator('.change-before a').first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.revolutionpermanente\.fr\//,
  );
  await expect(recipient.locator('.change-after a').last()).toHaveAttribute(
    'href',
    /^https:\/\/www\.youtube\.com\//,
  );
  expect(
    await recipient.evaluate(() => localStorage.getItem('polradar.follow.v1')),
  ).toBeNull();
  expect(
    await recipient
      .locator('#depuis-hier')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
  await recipient.getByRole('link', { name: 'Revenir à mon suivi' }).click();
  await expect(recipient.locator('#since-cards article')).toHaveCount(0);
  await clean.close();
});

test('Mon suivi reprend depuis la dernière visite et la conserve si le journal échoue', async ({
  page,
}) => {
  const key = 'polradar.follow.v1';
  const previous = '2026-11-22T17:15:00Z';
  await page.clock.setFixedTime(snapshotDay);
  await page.addInitScript(
    ({ key, previous }) => {
      if (!localStorage.getItem(key)) {
        localStorage.setItem(
          key,
          JSON.stringify({
            candidates: ['kazib'],
            themes: [],
            lastVisit: previous,
          }),
        );
      }
    },
    { key, previous },
  );
  const savedVisit = () =>
    page.evaluate(
      (storageKey) => JSON.parse(localStorage.getItem(storageKey)!).lastVisit,
      key,
    );
  const shard = '**/api/suivi/2026-11-22.json';
  await page.route(shard, (route) => route.fulfill({ status: 503, body: '' }));
  await page.goto('/suivi/');
  const status = page.locator('#since-status');
  const lastVisit = page.getByRole('radio', {
    name: 'Depuis votre dernière visite',
  });
  await expect(lastVisit).toBeChecked();
  await expect(status).toContainText('indisponible');
  expect(await savedVisit()).toBe(previous);

  await page.unroute(shard);
  await page.reload();
  await expect(lastVisit).toBeChecked();
  await expect(status).toContainText('depuis votre dernière visite.');
  await expect(
    page.locator(`#since-cards a[href="${sharedMeeting}"]`),
  ).toBeVisible();
  await expect.poll(savedVisit).toBe(snapshotDay.toISOString());

  await page.setViewportSize({ width: 360, height: 800 });
  await lastVisit.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: '24 heures' })).toBeFocused();
  await expect(page.getByRole('radio', { name: '24 heures' })).toBeChecked();
  await expect(status).toContainText('24 heures');
  expect(
    await page
      .locator('#depuis-hier')
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});

test('Mon suivi annonce la limite d’une semaine pour une visite plus ancienne', async ({
  page,
}) => {
  await page.clock.setFixedTime(snapshotDay);
  await page.addInitScript(() => {
    localStorage.setItem(
      'polradar.follow.v1',
      JSON.stringify({
        candidates: ['kazib'],
        themes: [],
        lastVisit: '2026-11-13T19:55:00Z',
      }),
    );
  });
  await page.goto('/suivi/');
  await expect(
    page.getByRole('radio', { name: 'Depuis votre dernière visite' }),
  ).toBeChecked();
  await expect(page.locator('#since-status')).toContainText(
    'sur les 7 derniers jours. Votre dernière visite est plus ancienne.',
  );
});

test('le suivi hebdomadaire distingue séance et consignation, pagine et signale un journal indisponible', async ({
  page,
}) => {
  await page.clock.setFixedTime(snapshotDay);
  await page.goto('/suivi/');
  await page.getByLabel('Rechercher un candidat').fill('lassalle');
  await page.locator('[data-follow-id=lassalle]').click();
  await expect(page.locator('#since-status')).toContainText('24 heures');
  await expect(
    page
      .locator('#since-cards .since-kind')
      .filter({ hasText: 'Vote documenté' }),
  ).toHaveCount(0);
  await page.getByRole('radio', { name: '7 jours' }).check();
  await expect(page.locator('#since-status')).toContainText('7 derniers jours');
  // Other documents added the same week may appear before the votes.
  const vote = page.locator('#since-cards article').filter({
    has: page.locator('a[href$="vote-48ba981444d0-an15-1814-lassalle"]'),
  });
  const next = page
    .locator('#since-pages')
    .getByRole('button', { name: 'Page suivante' });
  while (!(await vote.count()) && (await next.isVisible())) await next.click();
  await expect(vote.locator('.change-context')).toContainText('26 mars 2019');
  await expect(vote.locator('.change-before')).toContainText(
    'Première inscription',
  );
  await expect(vote.locator('.since-time')).toHaveAttribute(
    'datetime',
    /^2026-11-20/,
  );
  await page.locator('#since-all').click();
  await expect(page.locator('#since-cards article')).toHaveCount(6);
  await expect(page.locator('#since-pages [aria-current=page]')).toHaveText(
    '1',
  );
  await next.press('Enter');
  await expect(page.locator('#since-pages [aria-current=page]')).toHaveText(
    '2',
  );
  await expect(page.locator('#since-cards article')).toHaveCount(6);
  await page.route('**/api/suivi/2026-11-22.json', (route) =>
    route.fulfill({ status: 503, body: '' }),
  );
  await page.goto(sharedMeeting);
  await page.reload();
  await expect(page.locator('#since-status')).toContainText('indisponible');
  await expect(page.locator('#since-cards article')).toHaveCount(0);
});

test('une correction retrouve les deux versions du corpus et leurs sources respectives', async ({
  page,
  request,
}) => {
  const day = '2026-11-20',
    id = 'lepen-europe-1-v2';
  const edition = await request.get('/api/suivi/' + day + '.json');
  expect(await edition.json()).toContain(id);
  await page.goto('/suivi/#changement=' + day + ':' + id);
  const card = page.locator('#since-cards article');
  await expect(card.locator('.since-kind')).toHaveText('Fiche corrigée');
  await expect(card.locator('.change-before')).toContainText(
    'Défendre l’arrêt du soutien français',
  );
  await expect(card.locator('.change-after')).toContainText(
    'maintenir les dons de matériel',
  );
  await expect(card.locator('.change-before a').first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.lemonde\.fr\//,
  );
  await expect(card.locator('.change-after a').first()).toHaveAttribute(
    'href',
    /^https:\/\/rassemblementnational\.fr\//,
  );
});

test('les loupes de recherche et le bouton de suivi conservent leurs pictogrammes et noms accessibles', async ({
  page,
}) => {
  await page.goto('/suivi/');
  await page.setViewportSize({ width: 390, height: 850 });
  const mobileSearch = page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Recherche', exact: true });
  await expect(mobileSearch).toBeVisible();
  await expect(mobileSearch).toHaveAttribute('href', '/recherche/');
  const loupe = mobileSearch.locator('.i-search');
  await expect(loupe).toBeVisible();
  expect((await loupe.boundingBox())!.width).toBeGreaterThanOrEqual(16);
  expect(
    await loupe.evaluate((el) => getComputedStyle(el).maskImage),
  ).toContain('/pictos-menu/');

  await page.setViewportSize({ width: 1280, height: 850 });
  const desktopSearch = page
    .getByRole('link', { name: 'Rechercher', exact: true })
    .first();
  await expect(desktopSearch).toBeVisible();
  expect(
    await desktopSearch.evaluate(
      (el) => getComputedStyle(el, '::before').maskImage,
    ),
  ).toContain('/pictos-menu/');
  expect(
    await desktopSearch.evaluate((el) =>
      parseFloat(getComputedStyle(el, '::before').width),
    ),
  ).toBeGreaterThanOrEqual(16);
  const follow = page.locator('[data-follow-id=kazib]');
  await page.getByLabel('Rechercher un candidat').fill('kazib');
  await expect(follow).toHaveAccessibleName(/Suivre.*Kazib/);
  expect(
    await follow.evaluate((el) => getComputedStyle(el, '::before').maskImage),
  ).toContain('/pictos-menu/');
});

test('un chargement en cours ne restaure pas une sélection effacée', async ({
  page,
}) => {
  let release: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/corpus.json', async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto('/suivi/');
  const received = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/corpus.json',
  );
  const candidate = page.locator('[data-follow-id=philippe]');
  try {
    await page.getByLabel('Rechercher un candidat').fill('philippe');
    await candidate.click();
    await expect(page.locator('#follow-status')).toHaveText(
      'Chargement des fiches suivies…',
    );
    await page.locator('#follow-clear').click();
    await expect(candidate).toHaveAttribute('aria-pressed', 'false');
  } finally {
    release!();
  }
  await (await received).finished();
  await expect(page.locator('#follow-results .measure-row')).toHaveCount(0);
  await expect(page.locator('#follow-status')).toHaveText(
    '0 fiche dans votre suivi',
  );
});

test('Mon suivi importe, exporte et efface ses choix dans le navigateur', async ({
  page,
}) => {
  const outbound: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' || new URL(request.url()).search)
      outbound.push(request.method());
  });
  await page.goto('/suivi/');
  const transfer = page.locator('#follow-transfer');
  await expect(transfer).toBeVisible();
  await transfer.locator('summary').press('Enter');
  await expect(transfer).toHaveAttribute('open', '');
  const file = page.getByLabel('Fichier de choix Polradar');
  const selection = {
    version: 1,
    candidates: [],
    themes: ['sante', 'retraites'],
  };
  const upload = (value: object) =>
    file.setInputFiles({
      name: 'choix.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(value)),
    });
  const replace = page.getByRole('button', { name: 'Remplacer mes choix' });
  await upload(selection);
  await replace.click();
  await expect(
    page.locator('#follow-feeds a[href="/rss/themes/sante.xml"]'),
  ).toBeVisible();
  await expect(
    page.locator('#follow-feeds a[href="/rss/themes/retraites.xml"]'),
  ).toBeVisible();
  const measures = page.locator('#follow-results .measure-row');
  await expect(measures).toHaveCount(12);
  const firstMeasure = await measures.first().textContent();
  const pages = page.locator('#follow-measure-pages');
  await pages.getByRole('button', { name: 'Page suivante' }).press('Enter');
  await expect(measures).toHaveCount(12);
  await expect(measures.first()).not.toHaveText(firstMeasure!);
  await expect(pages.locator('[aria-current=page]')).toHaveText('2');

  await upload({ ...selection, themes: ['sante', 'inconnu'] });
  await replace.click();
  await expect(page.locator('#follow-transfer-status')).toContainText(
    'sélection Polradar valide',
  );
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter mes choix' }).click();
  const download = await pending;
  expect(JSON.parse(await readFile(await download.path(), 'utf8'))).toEqual(
    selection,
  );

  await page.getByRole('button', { name: 'Effacer mon suivi' }).click();
  await expect(page.locator('#follow-feeds a')).toHaveCount(0);
  expect(outbound).toEqual([]);
});
