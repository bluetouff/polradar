import { expect, test } from '@playwright/test';
import { expectEmptySeries } from './radar-empty-series';
import { readFile } from 'node:fs/promises';
import type { Change } from '../../src/lib/follow-view';

test('the journal retains earlier English titles, editions and funding after a programme update', async ({
  request,
}) => {
  const journal = async (day: string): Promise<Change[]> =>
    (await (await request.get('/en/watchlist/changes/' + day + '.json')).json())
      .entries;
  const first = (await journal('2026-11-27')).find(
    (row) =>
      row.id === 'polony-evaluations-nationales-certifications-anonymes-v1',
  );
  expect(first).toMatchObject({
    titleLang: 'en',
    href: expect.stringContaining('#' + first?.id),
  });
  expect(first?.after?.fields).toContainEqual(
    expect.objectContaining({ label: 'Proposal', lang: 'en' }),
  );
  const second = (await journal('2026-12-06')).find(
    (row) => row.id === 'polony-orienter-epargne-fonds-souverain-v2',
  );
  expect(second).toMatchObject({
    contextLang: 'en',
    context: expect.stringContaining('6 December 2026'),
  });
  expect(second?.after?.fields).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ label: 'Edition', lang: 'en' }),
      {
        label: 'Funding',
        lang: 'en',
        text: expect.stringMatching(/household savings/i),
      },
    ]),
  );
});

test('a historical record, version comparison and export use the same reviewed copy', async ({
  page,
  request,
}) => {
  const id = 'melenchon-retraites-1';
  const version = id + '-v1';
  const book = await (await request.get('/api/presentations-en.json')).json();
  const copy = book.policies.find(
    (row: { versionId: string }) => row.versionId === version,
  );
  expect(copy).toMatchObject({ id, versionId: version, review: 'editorial' });
  expect(copy.summary).toContain('40 years of contributions');
  await page.goto('/en/records/' + id + '/#' + version);
  const earlier = page.locator('#' + version);
  await expect(
    earlier.getByRole('heading', { name: copy.title }),
  ).toHaveAttribute('lang', 'en');
  await expect(earlier.getByText(copy.summary, { exact: true })).toBeVisible();
  await expect(
    earlier.getByRole('link', { name: 'Version 1 (French)' }),
  ).toHaveAttribute('href', '/mesures/' + id + '/#version-1');
  await page.goto(
    '/en/history/#comparaison-historique?mesure=' + id + '&avant=1&apres=2',
  );
  await expect(
    page
      .locator('#history-result')
      .getByRole('link', { name: 'Read version 1 in English' }),
  ).toHaveAttribute('href', '/en/records/' + id + '/#' + version);
  await expect(
    page
      .locator('#history-result .diff-before')
      .filter({ hasText: copy.title })
      .first(),
  ).toBeVisible();
});

test('watchlist links open the same event in the English journal and agenda', async ({
  page,
  request,
}) => {
  const day = '2026-12-11';
  const french = await (
    await request.get('/api/suivi/' + day + '.json')
  ).json();
  const english = await (
    await request.get('/en/watchlist/changes/' + day + '.json')
  ).json();
  const build = await (await request.get('/build.json')).json();
  expect(english.sourceCommit).toBe(build.sourceCommit);
  const identity = (entry: string | { id: string }) =>
    typeof entry === 'string' ? entry : entry.id;
  expect(english.entries.map(identity)).toEqual(french.map(identity));
  const row = english.entries.find((entry: { id: string }) =>
    entry.id.endsWith('-glucksmann-meeting-toulouse-20270131'),
  );
  expect(row).toMatchObject({ titleLang: 'en', contextLang: 'en' });
  await page.goto('/en/watchlist/#changement=' + day + ':' + row.id);
  const card = page.locator('.change-card');
  expect(row.label).toMatch(/^Event (added|updated)$/);
  await expect(card.locator('.since-kind')).toHaveText(row.label);
  await expect(card.getByRole('heading', { name: row.title })).toHaveAttribute(
    'lang',
    'en',
  );
  await expect(card.getByText('When')).toBeVisible();
  await expect(
    card.getByRole('link', { name: 'Open the event' }),
  ).toHaveAttribute(
    'href',
    '/en/campaign-agenda/#glucksmann-meeting-toulouse-20270131',
  );
});

test('English search keeps facets across the POST request, history and saved views', async ({
  page,
}) => {
  const requests: unknown[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({
      json: {
        revisionDuSite: 'b'.repeat(40),
        donnees: {
          etat: 'sans-resultat',
          resultats: [],
          presentation: { language: 'en', title: 'Search results' },
        },
      },
    });
  });
  await page.goto('/en/search/');
  await page.getByText('Filter by candidate, topic, type or year').click();
  await page
    .getByRole('combobox', { name: 'Candidate', exact: true })
    .selectOption('attal');
  await page
    .getByRole('combobox', { name: 'Topic', exact: true })
    .selectOption('retraites');
  await page.getByLabel('Document type').selectOption('mesure');
  await page.getByLabel('Publication year').selectOption('2026');
  await page.getByLabel('Include 2022 archives').check();
  await page.getByLabel('Search type').selectOption('recherche');
  await page.getByLabel('Question or search terms').fill('pension reform');
  await page
    .getByRole('button', { name: 'Search', exact: true })
    .press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Search results' }),
  ).toBeFocused();
  expect(requests[0]).toMatchObject({
    question: 'pension reform',
    mode: 'recherche',
    language: 'en',
    constraints: {
      candidates: ['attal'],
      theme: 'retraites',
      type: 'mesure',
      catalogueYear: '2026',
      archives: true,
    },
  });
  await page.getByRole('button', { name: 'Save to my watchlist' }).click();
  await expect(page.locator('[data-en-search-status]')).toHaveText(
    'Search saved to My watchlist.',
  );
  await page.goto('/en/watchlist/');
  await page
    .locator('#saved-views-list')
    .getByRole('link', { name: 'pension reform' })
    .click();
  await expect(
    page.getByRole('combobox', { name: 'Candidate', exact: true }),
  ).toHaveValue('attal');
  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1]).toEqual(requests[0]);
  expect(new URL(page.url()).search).toBe('');
});

test('English comparisons export matched question versions and can include 2022 records', async ({
  page,
  request,
}) => {
  const question = 'fiscalite-csg-salaires';
  const data = await (
    await request.get('/en/compare/questions/' + question + '.json')
  ).json();
  await page.goto(
    '/en/compare/#comparaison?c=attal,glucksmann&question=' + question,
  );
  await expect(page.locator('#en-compare-heading')).toHaveText(data.title);
  await expect(
    page.getByRole('link', {
      name: 'Open the policy question and its sources',
    }),
  ).toHaveAttribute('href', '/en/questions/' + question + '/');
  await page.locator('.programme-tools summary').press('Enter');
  const exported = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const file = await exported;
  const body = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(body.question).toBe(question);
  expect(body.candidates[0].records).toEqual(data.candidates.attal);
  await page.locator('.programme-tools summary').press('Enter');
  await page.goto(
    '/en/compare/#comparaison?c=lepen,zemmour&theme=immigration&archives=1',
  );
  await expect(page.locator('[data-compare-count]').first()).toContainText(
    'from the 2022 archive',
  );
  await page.locator('.programme-tools summary').press('Enter');
  const historic = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON' }).click();
  const archive = JSON.parse(
    await readFile(await (await historic).path(), 'utf8'),
  );
  expect(archive.includesArchives).toBe(true);
  expect(
    archive.candidates[0].records.some((record: { versionId: string }) =>
      record.versionId.startsWith('lepen-immigration-1-v'),
    ),
  ).toBe(true);
  await page.goto(
    '/en/compare/#comparaison?c=lepen,zemmour&theme=immigration&revision=' +
      '0'.repeat(40),
  );
  await expect(
    page.getByText('This link refers to a different edition.'),
  ).toBeVisible();
  await expect(page.locator('#comparison-export')).toBeHidden();
});

test('English polls expose selectable scenarios and standalone publication tools', async ({
  page,
  request,
}) => {
  await page.goto('/en/polls/');
  await page
    .getByText('Choose an election round, pollster and scenario')
    .click();
  await page.getByLabel('Election round').selectOption('second');
  await expect(page.locator('#poll-status')).toContainText('Run-off');
  const downloads = page.waitForEvent('download');
  await page.locator('#poll-export-json').click();
  const file = await downloads;
  const { scenario } = JSON.parse(await readFile(await file.path(), 'utf8'));
  expect(scenario.round).toBe('second');
  await page.goto('/en/polls/embed/cluster17-2026-11-11-attal/');
  const fixed = await page.locator('#code-figee').inputValue();
  expect(fixed).toContain('<figure lang="en">');
  const svg = Buffer.from(/base64,([^"]+)/.exec(fixed)![1], 'base64').toString(
    'utf8',
  );
  expect(svg).toContain('xml:lang="en"');
  expect(svg).toContain('First-round voting intentions');
  const feed = await request.get('/en/radar/rss.xml');
  expect(feed.ok()).toBe(true);
  expect(await feed.text()).toContain('<language>en</language>');
  await page.goto('/en/radar/');
  const data = await (await request.get('/api/radar/v1.json')).json();
  if (!data.series.length) await expectEmptySeries(page, data, 'en');
  else await expect(page.locator('#series-group')).toBeEnabled();
  await page.locator('#chronologie').scrollIntoViewIfNeeded();
  await expect(page.locator('#chron-enquete')).toBeEnabled();
  await expect(page.locator('#radar-media-name')).toBeVisible();
});

test('English comparison pickers and candidate order work with the keyboard', async ({
  page,
}) => {
  await page.goto('/en/compare/');
  await page.getByRole('button', { name: 'Filter questions' }).press('Enter');
  const questions = page.getByRole('dialog', { name: 'Filter questions' });
  const keyword = questions.getByRole('searchbox', {
    name: 'Keyword or topic',
  });
  await expect(keyword).toBeFocused();
  await keyword.fill('csg earned income');
  const match = questions.getByRole('button', {
    name: /cut or abolish the CSG/,
  });
  await match.press('Enter');
  const subject = page.getByRole('combobox', { name: 'Policy question' });
  await expect(subject).toBeFocused();
  await expect(subject).toHaveValue('fiscalite-csg-salaires');
  await page
    .getByRole('combobox', { name: 'Candidates to compare' })
    .selectOption('3');
  await page.getByRole('button', { name: 'Find candidate 3' }).press('Enter');
  const candidate = page.getByRole('searchbox', { name: 'First or last name' });
  await candidate.fill('gluksmann');
  await candidate.press('ArrowDown');
  await expect(
    page.getByRole('button', { name: 'Raphaël Glucksmann' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Candidate 3', exact: true }),
  ).toHaveValue('glucksmann');
  const move = page.getByRole('button', { name: 'Move candidate 3 earlier' });
  await move.focus();
  await expect(move).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Candidate 2', exact: true }),
  ).toHaveValue('glucksmann');
  const remove = page.getByRole('button', { name: 'Remove candidate 3' });
  await remove.focus();
  await expect(remove).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('combobox', { name: 'Candidates to compare' }),
  ).toHaveValue('2');
  await page
    .getByRole('button', { name: 'Compare', exact: true })
    .press('Enter');
  await expect(page.locator('#en-compare-heading')).toContainText(
    'CSG social levy',
  );
});

test('English Radar priorities and Studio charts retain their edition and figures', async ({
  page,
  request,
}) => {
  const radar = await (await request.get('/api/radar/v1.json')).json();
  const chart = '/en/studio/assets/radar-priorites.svg';
  await page.goto('/en/radar/#preoccupations-programmes');
  await expect(
    page.getByRole('heading', {
      name: 'Voters’ priorities and documented proposals',
    }),
  ).toBeVisible();
  await expect(
    page.locator('#preoccupations-programmes meter').first(),
  ).toHaveAttribute(
    'value',
    String(radar.priorities.survey.options[0].percentage),
  );
  const csv = await (await request.get('/en/radar/programmes-csv.txt')).text();
  expect(csv).toContain(radar.sourceCommit);
  expect(csv.trim().split('\r\n')).toHaveLength(
    radar.priorities.proposals.length + 1,
  );
  await page.goto('/en/studio/catalogue/');
  const pollingRadar = page
    .locator('summary')
    .filter({ hasText: /^\s*Polling Radar\s*\(/ });
  await pollingRadar.click();
  await expect(
    page.getByRole('link', {
      name: 'Priorities for the next president and government · SVG',
    }),
  ).toHaveAttribute('href', chart);
  await page.goto(chart);
  await expect(page.locator('svg').first()).toHaveAttribute('xml:lang', 'en');
  const publication = JSON.parse(
    (await page.locator('#polradar-data').textContent())!,
  );
  expect(publication.sourceCommit).toBe(radar.sourceCommit);
  expect(publication.rows.map((row: unknown[]) => row[4])).toEqual(
    radar.priorities.survey.options.map(
      (option: { percentage: number }) => option.percentage,
    ),
  );
});

test('English simulator proposal notes preserve the conditions of the original record', async ({
  page,
}) => {
  await page.goto('/en/compare/retirement-cohorts/');
  const note = page.getByText(
    'The programme would require ten years of contributions for a minimum pension and twenty years of contributions in France to qualify for a pension. It does not explain how the two rules would work together.',
    { exact: false },
  );
  await expect(note).toHaveAttribute('lang', 'en');
});

test('the watchlist keeps the same choices across both editions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/en/candidates/attal/');
  await page
    .getByRole('button', { name: /Follow this candidate.*Gabriel Attal/ })
    .press('Enter');
  await expect(
    page.getByRole('button', { name: /Following.*Gabriel Attal/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page
    .locator('.site-navigation')
    .getByRole('link', { name: 'Watchlist' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'My watchlist' }),
  ).toBeVisible();
  await expect(page.locator('#follow-status')).toContainText(
    'followed records',
  );
  await expect(page.locator('#follow-results h3 a').first()).toHaveAttribute(
    'href',
    /^\/en\/records\//,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.locator('.language-switch').click();
  await expect(page.getByRole('heading', { name: 'Mon suivi' })).toBeVisible();
  await expect(page.locator('#follow-status')).toContainText(
    'fiches dans votre suivi',
  );
});

test('English research folders reopen in French with the same versioned reference', async ({
  page,
}) => {
  const record = '/en/records/attal-simplifier-forages-geothermiques/';
  await page.goto(record);
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.getByRole('button', { name: 'Add to a research folder' }).click();
  await page.getByLabel('New folder name').fill('Geothermal permits');
  await page.getByRole('button', { name: 'Add', exact: true }).press('Enter');
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText(
    'Reference saved in this browser.',
  );
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'My research folders' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Geothermal permits' }),
  ).toBeVisible();
  await expect(
    page.locator('#investigation-references a[href="' + record + '"]'),
  ).toContainText(title);
  await page.locator('.language-switch').click();
  await expect(
    page.getByRole('heading', { name: 'Mes dossiers d’enquête' }),
  ).toBeVisible();
  await expect(
    page.locator('#investigation-references a[href="' + record + '"]'),
  ).toContainText(title);
});

test('six English comparison slots and a saved search reopen with their original criteria', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/en/compare/?left=melenchon&right=attal&topic=immigration');
  const getCandidates = (index: number) =>
    page.getByRole('combobox', { name: 'Candidate ' + index, exact: true });
  await expect(getCandidates(1)).toHaveValue('melenchon');
  await page.getByLabel('Candidates to compare').selectOption('6');
  for (const [i, id] of ['philippe', 'lepen', 'roussel', 'tondelier'].entries())
    await getCandidates(i + 3).selectOption(id);
  await page
    .getByRole('button', { name: 'Compare', exact: true })
    .press('Enter');
  const tabs = page.getByRole('tablist');
  await expect(tabs.getByRole('tab')).toHaveCount(6);
  await tabs.getByRole('tab').first().press('End');
  await expect(
    tabs.getByRole('tab', {
      name: 'Marine Tondelier · withdrawn',
      exact: true,
    }),
  ).toBeFocused();
  expect(new URL(page.url()).search).toBe('');
  await expect(page).toHaveURL(
    /#comparaison\?theme=immigration&c=melenchon%2Cattal%2Cphilippe%2Clepen%2Croussel%2Ctondelier$/,
  );
  await page.locator('.programme-tools summary').press('Enter');
  await page
    .getByRole('button', { name: 'Save to my watchlist' })
    .press('Enter');
  await expect(page.locator('[data-compare-action-status]')).toHaveText(
    'Comparison saved to My watchlist.',
  );
  await page.goto('/en/search/');
  await page.locator('[name=question]').fill('pension reform');
  await page.getByLabel('Search type').selectOption('recherche');
  await page
    .getByRole('button', { name: 'Save to my watchlist' })
    .press('Enter');
  await expect(page.locator('[data-en-search-status]')).toHaveText(
    'Search saved to My watchlist.',
  );
  await page.goto('/en/watchlist/');
  await expect(
    page
      .locator('#saved-views-list')
      .getByRole('link', { name: /pension reform/ }),
  ).toHaveAttribute(
    'href',
    '/en/search/#q-local=pension+reform&mode=recherche',
  );
  const comparison = page
    .locator('#saved-views-list')
    .getByRole('link', { name: /Immigration.*Jean-Luc Mélenchon/ });
  await comparison.click();
  await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(6);
});

test('the English share card and archive language links stay in context without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/archive/');
    await expect(page.locator('.language-switch')).toHaveAttribute(
      'href',
      '/mesures/#scope=archive&archives=1',
    );
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
      'content',
      'Polradar · 2022 policy archive',
    );
    await expect(
      page.getByRole('navigation', { name: 'Share this page' }),
    ).toBeVisible();
    await page.goto('/en/briefs/editions/');
    await expect(page.locator('.language-switch')).toHaveAttribute(
      'href',
      '/breves/',
    );
    await page.goto('/en/polls/cluster17-2026-11-09/');
    await expect(page.locator('.language-switch')).toHaveAttribute(
      'href',
      /^\/sondages\/#enquete=/,
    );
  } finally {
    await context.close();
  }
});

test('English Radar dates and poll evidence keep their reviewed wording', async ({
  page,
}) => {
  await page.goto('/en/radar/#chronologie');
  const event = 'evenement-parrainages-presidentielle-transmission-en-ligne';
  const title =
    'Elected officials will be able to submit presidential endorsements online';
  const events = page.locator('#chron-evenement');
  await expect(events.locator(`[value="${event}"]`)).toHaveText(
    new RegExp(title),
  );
  await events.selectOption(event);
  await expect(
    page.locator('#' + event).getByRole('heading', { name: title }),
  ).toBeVisible();
  await page.goto('/en/polls/ifop-2026-11-27/#ifop-2026-12-01-10405-p13');
  const poll = page.locator('#ifop-2026-12-01-10405-p13');
  if (!(await poll.evaluate((element) => (element as HTMLDetailsElement).open)))
    await poll.locator(':scope > summary').click();
  await poll.getByText('Method and original sources', { exact: true }).click();
  await expect(
    poll.getByText(
      'First round · Gabriel Attal as the sole candidate of the right and centre',
      { exact: true },
    ),
  ).toBeVisible();
});

test('English archives keep navigation and documentary passages in context', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/briefs/editions/2026-11-22/');
    await expect(
      page.getByRole('link', { name: 'RSS feed', exact: true }).first(),
    ).toHaveAttribute('href', '/en/briefs/rss.xml');
    await expect(
      page
        .locator('.edition-actions')
        .getByRole('link', { name: 'My watchlist' }),
    ).toHaveAttribute('href', '/en/watchlist/');

    await page.goto('/en/updates/archives/');
    const change = page
      .getByText('Marine Le Pen · Contract updated', { exact: true })
      .first();
    const items = page.locator('.entry-items').filter({ has: change }).first();
    const run = page.locator('.daily-run').filter({ has: items }).first();
    if (
      !(await run.evaluate((element) => (element as HTMLDetailsElement).open))
    )
      await run.locator(':scope > summary').click();
    await items.locator(':scope > summary').click();
    await expect(change).toBeVisible();

    await page.goto('/en/documents/');
    const passages = page.locator('.doc-passages:has(> details)').first();
    await passages.locator(':scope > summary').click();
    const remaining = passages.locator(':scope > details');
    await remaining.locator(':scope > summary').press('Enter');
    const record = remaining.locator('a[href^="/en/records/"]').first();
    await expect(record).toBeVisible();
    const target = await record.getAttribute('href');
    expect(await page.request.get(target!)).toBeOK();

    await page.setViewportSize({ width: 320, height: 740 });
    await page.goto('/en/documents/authors/cnews/');
    const cited = page
      .locator('.doc-passages')
      .filter({ hasText: 'Give courts the means to punish unlawful speech' })
      .first();
    await cited.locator(':scope > summary').press('Enter');
    const reference = cited
      .locator('li details')
      .filter({ hasText: '01:44 à 01:54' })
      .first();
    const label = reference.locator('summary');
    await expect(label).toHaveText('Source reference (French)');
    const original = reference.locator('[lang="fr"]');
    await expect(original).toBeHidden();
    await label.press('Enter');
    await expect(label).toBeFocused();
    await expect(original).toBeVisible();
    await expect(original).toContainText('01:44 à 01:54');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await context.close();
  }
});

test('polling methodology and the CSV follow the selected scenario in English', async ({
  page,
}) => {
  await page.goto('/en/polls/#enquete=opinionway-2026-12-10-10424-p15');
  const base = page.locator('[data-poll-base]');
  await expect(page.locator('#poll-scenario')).toBeEnabled();
  await expect(base).toHaveAttribute('lang', 'en');
  await expect(base).toContainText('9 or 10 out of 10');
  const download = page.waitForEvent('download');
  await page.locator('#poll-export').click();
  const csv = await readFile(await (await download).path(), 'utf8');
  expect(csv).toContain('"Original question","Respondent base"');
  expect(csv).toContain('"' + (await base.innerText()).trim() + '"');
  await page.goto('/en/polls/#enquete=harris-2026-11-09-duel-glucksmann');
  await expect(base).toHaveAttribute('lang', 'en');
  await expect(base).toContainText('certain to vote and named a candidate');
  await expect(page.locator('[data-poll-uncertainty]')).toContainText(
    'Reported margin of error: 3 percentage points.',
  );
});
