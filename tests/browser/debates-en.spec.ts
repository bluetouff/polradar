import { expect, test, type Page } from '@playwright/test';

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
