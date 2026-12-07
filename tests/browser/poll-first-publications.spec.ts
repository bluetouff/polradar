import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('les trois terrains 2024 et les cas de contrôle restent distincts dans le rapprochement', async ({
  page,
  request,
}) => {
  const { polls } = await (await request.get('/api/corpus.json')).json();
  await page.goto('/sondages/rapprochement/');
  await expect(
    page.getByRole('heading', { name: 'Décisions documentées' }),
  ).toBeVisible();
  for (const [id, sample, registered] of [
    ['harris-commission-9888', 2496, 2318],
    ['ifop-fiducial-commission-9889', 1204, 1107],
    ['ifop-fiducial-commission-9894', 1202, 1101],
  ] as const) {
    const wave = polls.filter(
      (poll: { surveyId: string }) => poll.surveyId === id,
    );
    expect(wave).toHaveLength(4);
    for (const poll of wave) {
      expect(poll.sampleSize).toBe(sample);
      expect(poll.registeredSample).toBe(registered);
      expect(poll.publicationDocuments.length).toBeGreaterThan(0);
    }
    await expect(
      page.locator(`#notice-${id.split('-').at(-1)} a`).first(),
    ).toHaveAttribute('href', new RegExp(id));
  }
  await expect(page.locator('#notice-10205')).toContainText(
    'Marine Le Pen ou Jordan Bardella',
  );
  await expect(page.locator('#notice-10228')).toContainText(
    'souhaitent la victoire',
  );
  const checkedBasis = page.locator('details.terrain-row').filter({
    hasText: 'Harris Interactive · 22 mars 2026',
  });
  await checkedBasis.locator('summary').click();
  await expect(checkedBasis).toContainText(
    'la notice indique un total de 1 062',
    { ignoreCase: true },
  );
  await expect(
    checkedBasis.getByRole('link', { name: 'Méthode de la notice 10165' }),
  ).toHaveAttribute('href', /10165-.*#page=3$/);
  await expect(
    page
      .locator('details.terrain-row summary')
      .filter({ hasText: 'Pièces rapprochées' }),
  ).toHaveCount(2);
  await expect(
    page
      .locator('details.terrain-row summary')
      .filter({ hasText: 'Enquête à périmètre distinct' }),
  ).toHaveCount(2);
  expect(polls.some((p: { id: string }) => p.id.includes('10228'))).toBeFalsy();
  const verian = polls.filter(
    (p: { surveyId: string }) => p.surveyId === 'verian-lhemicycle-2025-11-20',
  );
  expect(verian).toHaveLength(5);
  expect(
    new Set(verian.map((p: { noticeSource: string }) => p.noticeSource)).size,
  ).toBe(2);
});

test('les autres enquêtes se lisent sur mobile sans JavaScript et renvoient au tableau officiel', async ({
  browser,
  baseURL,
  request,
}) => {
  const response = await request.get('/api/notices-sondages.json');
  const { notices, specialStudies } = await response.json();
  const ipsos = notices.find(
    (entry: { number: string }) => entry.number === '10338',
  );
  expect(ipsos.url).toBe(
    'https://www.commission-des-sondages.fr/notices/medias/fichiers/add/2357',
  );
  expect(ipsos.downloadUrl).toBe(
    'https://www.commission-des-sondages.fr/medias/fichiers/open/2357',
  );
  const study = specialStudies.find(
    (entry: { number: string }) => entry.number === '10291',
  );
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/sondages/enquetes/#notice-2309');
    const panel = page.locator('#notice-2309');
    await expect(
      panel.getByRole('heading', { name: 'Participation des 18–29 ans' }),
    ).toBeVisible();
    const disclosure = panel.locator('summary');
    await disclosure.focus();
    await expect(disclosure).toBeFocused();
    await disclosure.press('Enter');
    await expect(panel.getByText('55 %', { exact: true })).toBeVisible();
    await expect(
      panel.getByRole('link', { name: 'Résultats, p. 26' }),
    ).toHaveAttribute('href', study.pdfUrl + '#page=26');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(360);

    const directId = 'toluna-harris-bien-vieillir-decembre-2026';
    const report = specialStudies.find(
      (entry: { id: string }) => entry.id === directId,
    );
    await page.goto('/breves/' + directId + '/');
    await page.getByRole('link', { name: /fiche de l’enquête Toluna/ }).click();
    const directPanel = page.locator('#' + directId);
    await directPanel.locator('summary').first().press('Enter');
    await expect(directPanel.getByText('62 %', { exact: true })).toBeVisible();
    await expect(
      directPanel.getByRole('link', { name: 'Résultats, p. 21' }),
    ).toHaveAttribute('href', report.pdfUrl + '#page=21');
    await expect(
      directPanel.getByRole('link', { name: /Rapport de l’institut/ }),
    ).toHaveAttribute('href', report.pdfUrl + '#page=3');

    const imageStudy = specialStudies.find(
      (entry: { number: string }) => entry.number === '10401',
    );
    const proof = imageStudy.tables[0];
    await page.goto('/sondages/enquetes/#notice-' + imageStudy.downloadId);
    const imagePanel = page.locator('#notice-' + imageStudy.downloadId);
    const firstTable = imagePanel.locator('details').first();
    await firstTable.locator('summary').press('Enter');
    await expect(
      firstTable.getByRole('link', {
        name: 'Résultats, p. ' + proof.resultPage,
      }),
    ).toHaveAttribute(
      'href',
      imageStudy.publication.pdfUrl + '#page=' + proof.resultPage,
    );
    await expect(
      firstTable.getByRole('link', { name: /^Question, p\./ }),
    ).toHaveAttribute(
      'href',
      imageStudy.pdfUrl + '#page=' + (proof.questionPage ?? proof.page),
    );
  } finally {
    await context.close();
  }
});

test('la première diffusion suit le scénario sur la page, dans le JSON et dans le CSV', async ({
  page,
  request,
}) => {
  const example = 'elabe-2026-11-14-philippe';
  const data = await (await request.get('/api/corpus.json')).json();
  const known = data.polls.find((p: { id: string }) => p.id === example);
  expect(known.firstPublication.media).toBe('elabe.fr');
  const unknown = data.polls.find(
    (p: { firstPublication: { status: string } }) =>
      p.firstPublication.status === 'inconnue',
  );
  const read = async (id: string) => {
    await page.goto('/sondages/#enquete=' + id);
    await page.reload();
    return page
      .locator('#poll-method dt')
      .filter({ hasText: 'Première diffusion' })
      .locator('..');
  };
  const detail = await read(example);
  await expect(detail).toContainText('elabe.fr');
  await expect(detail).toContainText('14 novembre 2026');
  await expect(detail.getByRole('link')).toHaveAttribute(
    'href',
    known.firstPublication.sourceUrl,
  );
  const downloading = page.waitForEvent('download');
  await page.locator('#poll-export').click();
  const file = await (await downloading).path();
  expect(file).toBeTruthy();
  const csv = await readFile(file!, 'utf8');
  expect(csv).toContain('Média de première diffusion');
  expect(csv).toContain(known.firstPublication.media);
  expect(csv).toContain(known.firstPublication.sourceUrl);
  if (unknown)
    await expect(await read(unknown.id)).toContainText(
      'Média et date non établis.',
    );
});

test('l’article de Sud Radio et son horodatage figurent dans le scénario, le CSV et le registre statique', async ({
  page,
  request,
  browser,
}) => {
  const corpus = await (await request.get('/api/corpus.json')).json();
  const poll = corpus.polls.find(
    (p: { surveyId: string }) => p.surveyId === 'ifop-sud-radio-2026-11-02',
  );
  const article = poll.publicationDocuments.find(
    (d: { kind: string }) => d.kind === 'article',
  );
  expect(article.date).toBe('2026-11-20');
  expect(article.localTime).toBe('14:42');
  await page.goto('/sondages/#enquete=' + poll.id);
  const method = page.locator('#poll-method');
  await expect(
    method.getByRole('link', { name: 'Article · Sud Radio' }),
  ).toHaveAttribute('href', article.url);
  await expect(method).toContainText('20 novembre 2026 à 14:42');
  await expect(method).toContainText('Média et date non établis.');
  const downloadEvent = page.waitForEvent('download');
  await page.locator('#poll-export').click();
  const file = await (await downloadEvent).path();
  expect(await readFile(file!, 'utf8')).toContain(article.url);
  const withoutJs = await browser.newContext({ javaScriptEnabled: false });
  try {
    const staticPage = await withoutJs.newPage();
    await staticPage.setViewportSize({ width: 320, height: 850 });
    await staticPage.goto(new URL('/sondages/', page.url()).href);
    const registry = staticPage.locator('#publications-enquetes');
    const summary = registry.locator('summary');
    await summary.focus();
    await staticPage.keyboard.press('Enter');
    await expect(registry).toHaveAttribute('open', '');
    await expect(
      registry.getByRole('heading', { name: 'novembre 2026' }),
    ).toBeVisible();
    expect(
      await staticPage.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    const row = registry.locator('[data-survey="ifop-sud-radio-2026-11-02"]');
    await expect(
      row.getByRole('link', { name: 'Article · Sud Radio' }),
    ).toHaveAttribute('href', article.url);
    await expect(row).toContainText('Première diffusion non établie.');
    await expect(
      registry.locator('[data-survey="ipsos-bva-2026-10-21"]'),
    ).toContainText('17:00');
    await expect(
      registry.locator('[data-survey="opinionway-cnews-2026-11-10"]'),
    ).toContainText('Notice · OpinionWay pour CNEWS');
  } finally {
    await withoutJs.close();
  }
});

test('un scénario historique s’ouvre dans le graphique et le téléchargement JSON porte sur la sélection', async ({
  page,
}) => {
  const id = 'opinionway-commission-10333-p13';
  await page.goto('/sondages/');
  const list = page.locator('details').filter({
    has: page.locator('summary', {
      hasText: 'Notices et scénarios intégrés',
    }),
  });
  await list.locator('summary').click();
  await list.locator(`a[href="#enquete=${id}"]`).click();
  await expect(page.locator('#poll-bar-date')).toContainText(
    'Jean-Luc Mélenchon contre Marine Le Pen',
  );
  await expect(page.locator('#poll-embed-link')).toBeHidden();
  await expect(page.locator('#poll-bars')).toContainText('69');
  const downloaded = page.waitForEvent('download');
  await page.locator('#poll-export-json').click();
  const file = await downloaded;
  const data = JSON.parse(await readFile((await file.path())!, 'utf8'));
  expect(data.scenario.id).toBe(id);
  expect(
    data.scenario.results.find((r: { id: string }) => r.id === 'lepen')
      .percentage,
  ).toBe(69);
  expect(data.sources[0].url).toMatch(/commission-des-sondages.fr/);
});
