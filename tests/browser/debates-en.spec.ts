import { expect, test, type Page } from '@playwright/test';

test('recorded interventions preserve their dates, evidence links and replay labels', async ({
  page,
  request,
}) => {
  const { items } = await (await request.get('/api/debats.json')).json();
  const riner = items.filter(
    (row: { event?: { id: string } }) =>
      row.event?.id === 'riner-guadeloupe-plan-eau-prix-produits-essentiels',
  );
  for (const row of riner) {
    expect(row).toMatchObject({
      date: '2026-12-26',
      dateType: 'intervention',
      source: { published: '2026-12-27' },
    });
  }
  expect(riner.map((row: { source: { id: string } }) => row.source.id)).toEqual(
    expect.arrayContaining([
      'franceinfo-riner-mesures-gosier-20261227',
      'riner-extrait-plan-eau-gosier-20261227',
      'franceinfo-riner-narcotrafic-gosier-20261227',
    ]),
  );
  expect(
    riner.map((row: { source: { url: string } }) => row.source.url),
  ).toEqual(
    expect.arrayContaining([
      'https://www.youtube.com/watch?v=iHMVaraXVt8&t=59s',
      'https://www.youtube.com/watch?v=A3cxgBOING4&t=96s',
    ]),
  );
  const melenchon = items.find(
    (row: { source: { id: string } }) =>
      row.source.id === 'grand-continent-melenchon-20261221',
  );
  expect(melenchon).toMatchObject({
    date: '2026-12-21',
    dateType: 'publication',
    version: 'melenchon-institutions-1-v3',
  });
  const lisnard = items.find(
    (row: { source: { id: string } }) =>
      row.source.id === 'lisnard-dlive-noel-20261222-1467s',
  );
  expect(lisnard.source.url).toBe(
    'https://www.youtube.com/watch?v=x1zq7Ul3_FA&t=1467s',
  );

  await page.goto('/en/debates/#' + riner[0].id);
  const rinerGroup = page.locator('#' + riner[0].event.id);
  await expect(rinerGroup.getByRole('heading', { level: 2 })).toContainText(
    'Teddy Riner',
  );
  await expect(
    rinerGroup.getByRole('link', { name: /full replay/ }),
  ).toHaveCount(0);
  await page.goto('/en/debates/#' + lisnard.id);
  await expect(
    page
      .locator('#' + lisnard.event.id)
      .getByRole('link', { name: /full replay/ }),
  ).toHaveAttribute('href', 'https://www.youtube.com/watch?v=x1zq7Ul3_FA');
  await page.goto('/en/debates/#' + melenchon.id);
  const entry = page.locator('[id="' + melenchon.id + '"]');
  await expect(entry.locator('h3 a')).toHaveAttribute(
    'href',
    '/en/records/melenchon-institutions-1/',
  );
  await expect(entry.locator('.debate-locator')).toHaveAttribute('lang', 'en');
});

test('English debates use the same related document filters, result groups and passages as French', async ({
  page: english,
  context,
}) => {
  const french = await context.newPage();
  await Promise.all([french.goto('/debats/'), english.goto('/en/debates/')]);
  const cards = (page: Page, selector: string) =>
    page.locator(selector).evaluateAll((rows) =>
      rows.map((row) => ({
        id: row.id,
        parent: row.closest('.debate-group')?.id,
        layout: Array.from(row.children, (node) => node.tagName),
        author: row.getAttribute('data-author'),
        topic: row.getAttribute('data-theme'),
        documents: row.getAttribute('data-documents'),
        source: row.querySelector('a.debate-source')?.getAttribute('href'),
      })),
    );
  expect(await cards(english, '.debate-row')).toEqual(
    await cards(french, '.debate-row'),
  );
  const englishDocuments = english.getByRole('combobox', {
    name: 'Related documents',
  });
  const frenchDocuments = french.getByRole('combobox', {
    name: 'Documents associés',
  });
  for (const kind of [
    'programme',
    'comparisons',
    'votes',
    'figures',
    'follow',
  ]) {
    await Promise.all([
      englishDocuments.selectOption(kind),
      frenchDocuments.selectOption(kind),
    ]);
    const stored = await cards(english, '.debate-row:visible');
    expect(stored.length).toBeGreaterThan(0);
    expect(
      stored.every(({ documents }) => documents?.split(' ').includes(kind)),
    ).toBe(true);
    expect(stored).toEqual(await cards(french, '.debate-row:visible'));
  }
  await expect(english).toHaveURL(/#document=follow$/);
  const row = english.locator('.debate-row:visible');
  await expect(row).toHaveCount(1);
  await row.locator('summary').press('Enter');
  await expect(
    row.getByRole('link', { name: /retirement age of 65/ }),
  ).toHaveAttribute('href', '/questions-suivies/philippe-retraites/');
  await expect(row.locator('.debate-source')).toHaveAttribute(
    'href',
    'https://www.youtube.com/watch?v=suRJpef7UGA&t=166s',
  );

  await english
    .getByRole('combobox', { name: 'Speaker' })
    .selectOption('Marine Le Pen');
  await expect(english.locator('#debate-count')).toContainText(
    'No passages found',
  );
  await english.getByRole('button', { name: 'Clear filters' }).press('Enter');
  await expect(englishDocuments).toHaveValue('');
  await expect(english.getByRole('combobox', { name: 'Speaker' })).toHaveValue(
    '',
  );
});

test('deep links open the dated source and the matching policy version in English', async ({
  browser,
  baseURL,
  request,
}) => {
  const data = await (await request.get('/api/debats.json')).json();
  const replay = data.items.filter(
    ({ source }: { source: { id: string } }) =>
      source.id === 'retailleau-lci-patrons',
  );
  expect(replay.length).toBeGreaterThan(0);
  for (const { source } of replay)
    expect(source.url).toBe(
      'https://www.tf1info.fr/replay-lci/videos/video-les-candidats-face-aux-petits-patrons-avec-bruno-retailleau-2477266.html',
    );
  const timestamped = data.items.find(
    ({ source }: { source: { id: string; passage: string } }) =>
      source.id === 'asselineau-thinkerview-20261130' &&
      source.passage.startsWith('1 h 35 min 42 s'),
  );
  expect(timestamped.source.url).toBe(
    'https://www.youtube.com/watch?v=dePAn-neqbw&t=5742s',
  );
  const liveblog = data.items.find(
    ({ version, source }: { version: string; source: { id: string } }) =>
      version === 'lepen-apprentissage-remuneration-v1' &&
      source.id === 'lci-restos-debat-16-novembre',
  );
  expect(liveblog.id).toBe(
    'lepen-apprentissage-remuneration-v3--lci-restos-debat-16-novembre--3',
  );
  expect(liveblog.source.url).toMatch(
    /^https:\/\/www\.tf1info\.fr\/.+-2471255\.html#post-2268ec43-0e44-48ea-b51f-4a77983e178f$/,
  );
  const associations = data.items.find(
    ({ version }: { version: string }) =>
      version === 'glucksmann-financement-associations-sur-cinq-ans-v1',
  );
  expect(associations.source.url).toMatch(
    /#post-cf6ba51c-1ae5-44ec-ab63-115649f740eb$/,
  );
  expect(associations.source.passage).toContain('21 h 57');

  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 850 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/debates/#' + liveblog.id);
    const entry = page.locator('[id="' + liveblog.id + '"]');
    await expect(entry.getByRole('heading', { level: 3 })).toHaveText(
      /apprentice/i,
    );
    await expect(entry.locator('h3 a')).toHaveAttribute(
      'href',
      '/en/records/lepen-apprentissage-remuneration/#lepen-apprentissage-remuneration-v1',
    );
    await expect(entry.locator('.debate-source')).toHaveAttribute(
      'href',
      liveblog.source.url,
    );
    await expect(entry.locator('.debate-locator')).toHaveAttribute(
      'lang',
      'en',
    );
    expect(
      await page.locator('html').evaluate((node) => node.scrollWidth),
    ).toBe(320);

    await page.goto('/en/debates/#' + associations.id);
    const correction = page.locator('[id="' + associations.id + '"]');
    await expect(correction.locator('.debate-locator')).toContainText(
      '21:57 Paris time',
    );
  } finally {
    await context.close();
  }
});
