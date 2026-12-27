import { expect, test } from '@playwright/test';

const signals = '/radar/signaux/';
test('Les deux rubriques du Radar restent lisibles sur mobile et la case est partageable au clavier', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/radar/');
    await expect(page.locator('.rf h2').first()).toBeInViewport();
    await expect(page.locator('.rf-jumps a[href="#sondage"]')).toBeInViewport();
    if (await page.locator('.rf-opening').count()) {
      await expect(
        page.locator('.rf-opening .rf-second').first(),
      ).toBeVisible();
      await expect(page.locator('.rf-opening .rf-second').last()).toBeVisible();
    }
    const cell = page.locator('.rb-table tbody a.rb-cell').first();
    await cell.scrollIntoViewIfNeeded();
    await expect(cell).toBeInViewport();
    await expect(cell).toHaveAccessibleName(
      /deux premiers|Classement indéterminé/,
    );
    await expect(page.locator('.rb-table tbody')).not.toContainText(
      /\d\/\d|[?*]/,
    );
    await expect(page.locator('.rb-log h2')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  const first = page.locator('.rb-table td a').first();
  const name = await first.getAttribute('aria-label');
  const link = new URL((await first.getAttribute('href')) || '', page.url());
  await first.focus();
  await expect(page.locator('.rb-reading')).toHaveText(name!);
  await first.press('Enter');
  const panel = page.locator('.rs-inspector');
  await expect(panel).toBeVisible();
  await expect(panel).toBeFocused();
  await expect(panel.locator('h3')).toContainText(name!.split(' · ')[0]);
  expect(
    new URLSearchParams(new URL(page.url()).hash.slice(1)).get('enquete'),
  ).toBe(new URLSearchParams(link.hash.slice(1)).get('enquete'));
  await expect(
    panel.getByRole('link', { name: 'Tableau source' }).first(),
  ).toHaveAttribute('href', /^https:\/\//);
  await page.reload();
  await expect(panel).toBeVisible();
  await panel.getByRole('button', { name: 'Fermer' }).press('Enter');
  const cell = page.locator('.rs-map button').first();
  await expect(cell).toBeFocused();
  await cell.press('Enter');
  await expect(panel).toBeFocused();
  await expect(cell).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('button', { name: 'Fermer' }).press('Enter');
  await expect(cell).toBeFocused();
  expect(errors).toEqual([]);
});
test('Les deux rangs correspondent au dernier sondage de premier tour pour tous les scénarios', async ({
  page,
  request,
}) => {
  type Row = {
    survey: string;
    round: string;
    end: string;
    published: string;
    id: string;
    results: { id: string; rank: number | null }[];
  };
  const doc: {
    rows: Row[];
    people: { id: string; name: string }[];
    asOf: string;
  } = await (await request.get('/api/radar/explorer.json')).json();
  const recent = doc.rows
    .filter(
      (r) =>
        r.round === 'premier' && r.end <= doc.asOf && r.published <= doc.asOf,
    )
    .sort(
      (a, b) =>
        b.published.localeCompare(a.published) ||
        b.end.localeCompare(a.end) ||
        a.id.localeCompare(b.id),
    );
  const rows = recent.filter((r) => r.survey === recent[0].survey);
  await page.goto('/radar/');
  await expect(page.locator('.rf-poll .rf-meta time')).toHaveAttribute(
    'datetime',
    recent[0].published,
  );
  await expect(page.locator('.rf-poll [data-rf-fieldwork]')).toHaveAttribute(
    'datetime',
    recent[0].end,
  );
  const select = page.locator('.rf-picker select');
  await expect(
    page.locator('#rf-lists > div:not([data-scenario="all"])'),
  ).toHaveCount(rows.length);
  for (const row of rows) {
    if (rows.length > 1) await select.selectOption(row.id);
    const list = page.locator('#rf-lists [data-scenario="' + row.id + '"]');
    await expect(list).toBeVisible();
    const leaders = row.results.filter((s) => s.rank != null && s.rank <= 4);
    await expect(list.locator('li')).toHaveCount(leaders.length);
    for (const result of leaders) {
      const item = list.locator('[data-person="' + result.id + '"]');
      const name = doc.people.find((p) => p.id === result.id)!.name;
      await expect(item.locator('b')).toContainText(name);
      await expect(item.locator('span')).toHaveText(String(result.rank));
    }
  }
  if (rows.length > 1) {
    await select.selectOption('all');
    for (const rank of [1, 2]) {
      const group = page.locator('.rf-counts').nth(rank - 1);
      const counts = new Map<string, number>();
      for (const row of rows) {
        const winners = row.results.filter((r) => r.rank === rank);
        const tie =
          winners.length > 1 ||
          (rank === 2 && row.results.filter((r) => r.rank === 1).length > 1);
        const label = tie
          ? 'Égalité'
          : (doc.people.find((p) => p.id === winners[0]?.id)?.name ??
            'Rang indéterminé');
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      await expect(group.locator('p')).toHaveCount(counts.size);
      for (const [label, n] of counts)
        await expect(
          group.locator('p').filter({ hasText: label }).locator('b'),
        ).toHaveText(n + ' sur ' + rows.length);
    }
    await select.selectOption(rows[0].id);
  }
  await page
    .locator('#rf-lists [data-scenario]:visible a')
    .first()
    .press('Enter');
  await expect(page).toHaveURL(/\/(radar\/enquetes|sondages)\//);
});

test('Les périodes du journal respectent le flux publié et les signaux ouvrent leurs preuves', async ({
  page,
  request,
}) => {
  const feed = await (await request.get('/api/radar/signaux.json')).json();
  const data = await (await request.get('/api/radar/explorer.json')).json();
  expect(feed.sourceCommit).toBe(data.sourceCommit);
  expect(feed.asOf).toBe(data.asOf);
  const ids = new Set(data.rows.map((r: { id: string }) => r.id));
  for (const signal of feed.signals) {
    expect(signal.rows.length).toBeGreaterThan(0);
    expect(signal.rows.every((id: string) => ids.has(id))).toBe(true);
  }
  await page.goto('/radar/');
  for (const days of [1, 7, 30]) {
    const tab = page.locator('[data-rb-days="' + days + '"]');
    await tab.press('Enter');
    await expect(tab).toHaveAttribute('aria-current', 'true');
    const since = new Date(feed.asOf);
    since.setUTCDate(since.getUTCDate() - days + 1);
    const items = feed.signals.filter(
      (s: { date: string }) => s.date >= since.toISOString().slice(0, 10),
    );
    const panel = page.locator('[data-rb-log="' + days + '"]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('li strong')).toHaveText(
      items.slice(0, 3).map((s: { headline: string }) => s.headline),
    );
  }
  await page.goto(signals + '#vue=journal&signal=' + feed.signals[0].id);
  await expect(page.locator('.rs-entry')).toHaveCount(1);
  await expect(page.locator('.rs-entry h3')).toHaveText(
    feed.signals[0].headline,
  );
  await expect(page.locator('.rs-entry details')).toHaveAttribute('open', '');
  await expect(page.locator('.rs-proof')).toHaveCount(
    feed.signals[0].rows.length,
  );
  await page.locator('#rs-jours').selectOption('90');
  await expect(page.locator('#rs-jours')).toBeFocused();
  await page.locator('#rs-type').selectOption('entree');
  await expect(page.locator('#rs-type')).toBeFocused();
  for (const tag of await page.locator('.rs-tag').allTextContents())
    expect(tag).toContain('Entrée');
  await page.goBack();
  await expect(page.locator('#rs-type')).toHaveValue('');
});
test('Les analyses complémentaires ont des filtres, une navigation et des limites explicites à 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(signals + '#vue=carte&candidat=philippe');
  const content = page.locator('#rs-content');
  await expect(content).toContainText('Carte des qualifications');
  await expect(page.locator('#rs-base')).toHaveValue('end');
  await page.locator('#rs-base').selectOption('published');
  await expect(page.locator('#rs-base')).toBeFocused();
  await expect(page).toHaveURL(/base=published/);
  for (const [tab, title] of [
    ['basculements', 'Basculements entre vagues'],
    ['conditions', 'selon les candidatures'],
    ['instituts', 'Convergences entre instituts'],
    ['couverture', 'Angles morts du premier tour'],
  ]) {
    await page.locator('[data-rs-tab="' + tab + '"]').press('Enter');
    await expect(content.locator('h2')).toContainText(title);
    await expect(page.locator('.rs-tabs [aria-current]')).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    if (tab === 'conditions')
      await expect(content).toContainText('aucun transfert de voix');
    if (tab === 'instituts')
      await expect(content).toContainText('Chaque institut compte une fois');
  }
  await expect(content).toContainText('Duels jamais recensés');
  const more = page.locator('.rs-missing .rs-load');
  if (await more.count()) {
    await more.press('Enter');
    await expect(page.locator('.rs-missing p').nth(12)).toBeFocused();
  }
  await page.goto(signals + '#vue=journal&signal=%3Cimg%20src%3Dx%3E');
  await expect(
    page.getByRole('alert').filter({ hasText: 'signal retiré' }),
  ).toBeVisible();
  await expect(content.locator('img')).toHaveCount(0);
});
test('Une édition incohérente laisse la carte et le journal statiques lisibles', async ({
  page,
}) => {
  await page.route('**/api/radar/signaux.json', (route) =>
    route.fulfill({ json: { version: 1, signals: [] } }),
  );
  await page.goto(signals);
  await expect(page.locator('#rs-alert')).toContainText('indisponibles');
  await expect(page.locator('#rs-static')).toBeVisible();
  await expect(page.locator('.rs-tabs')).toBeHidden();
});
test('Sans JavaScript la lecture des résultats et les liens de preuves restent utilisables', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 740 },
  });
  await page.goto('/radar/');
  await expect(page.locator('.rf h2').first()).toBeInViewport();
  if (await page.locator('.rf-opening').count()) {
    await page.locator('.rf-opening summary').press('Enter');
    await expect(page.locator('.rf-opening table')).toBeVisible();
    await expect(page.locator('.rf-opening a').first()).toHaveAttribute(
      'href',
      /^https:.*#page=\d+$/,
    );
  }
  await expect(
    page.locator('#rf-lists [data-scenario]:visible a').first(),
  ).toBeVisible();
  if (await page.locator('.rf-toggle').count()) {
    await page.locator('.rf-toggle input').first().press('ArrowRight');
    await expect(page.locator('.rf-duel').first()).toBeVisible();
  }
  await expect(page.locator('.rb-table')).toBeVisible();
  await expect(page.locator('#radar-question')).toBeHidden();
  await page.locator('[data-rb-days="30"]').click();
  await expect(page.locator('#rs-static h2')).toHaveCount(2);
  await expect(page.locator('#rs-static th a').first()).toHaveAttribute(
    'href',
    /^\/sondages\//,
  );
  // This is a full navigation without JS. Wait for the stylesheet that
  // confines the wide table to its own scroll container.
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.goto('/en/radar/');
  await expect(page.locator('#radar-question')).toBeHidden();
  await page.locator('[data-rb-days="30"]').click();
  await expect(page.locator('#rs-static h2')).toHaveCount(2);
  await expect(page.locator('#rs-static th a').first()).toHaveAttribute(
    'href',
    /^\/en\/polls\//,
  );
  await page.waitForLoadState('load');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.close();
});

test('English signals share the same observations and support keyboard navigation in all six views', async ({
  page,
  request,
}) => {
  type Signal = {
    id: string;
    date: string;
    kind: string;
    people: string[];
    rows: string[];
    headline: string;
    detail: string;
    link: string;
  };
  const load = async (
    path: string,
  ): Promise<{ sourceCommit: string; asOf: string; signals: Signal[] }> => {
    const response = await request.get(path);
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const fr = await load('/api/radar/signaux.json');
  const en = await load('/en/radar/signals/data.json');
  const evidence = ({ id, date, kind, people, rows }: Signal) => ({
    id,
    date,
    kind,
    people,
    rows,
  });
  expect(en.sourceCommit).toBe(fr.sourceCommit);
  expect(en.asOf).toBe(fr.asOf);
  expect(en.signals.map(evidence)).toEqual(fr.signals.map(evidence));
  expect(
    en.signals.every(
      (e, i) =>
        e.link.startsWith('/en/') &&
        e.headline !== fr.signals[i].headline &&
        e.detail !== fr.signals[i].detail,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/en/radar/');
  await expect(page.locator('.rb-table tbody a.rb-cell').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.locator('.rb-table td a').first().press('Enter');
  const panel = page.locator('.rs-inspector');
  await expect(panel).toBeFocused();
  await expect(
    panel.getByRole('link', { name: 'View rankings' }),
  ).toHaveAttribute('href', /^\/en\/radar\/explorer\//);
  await expect(
    panel.getByRole('link', { name: 'Poll details' }).first(),
  ).toHaveAttribute('href', /^\/en\/polls\//);
  await panel.getByRole('button', { name: 'Close' }).press('Enter');
  await expect(page.locator('.rs-map button').first()).toBeFocused();
  const first = en.signals[0];
  await page.goto('/en/radar/signals/#vue=journal&signal=' + first.id);
  const content = page.locator('#rs-content');
  await expect(content.locator('.rs-entry h3')).toHaveText(first.headline);
  await expect(content.locator('summary')).toHaveText('Results and sources');
  for (const view of [
    'carte',
    'journal',
    'basculements',
    'conditions',
    'instituts',
    'couverture',
  ]) {
    const tab = page.locator('[data-rs-tab="' + view + '"]');
    await tab.press('Enter');
    await expect(tab).toHaveAttribute('aria-current', 'page');
    await expect(tab).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  }
  await expect(
    content.getByRole('heading', { name: 'Gaps in first-round polling' }),
  ).toBeVisible();
  const period = page.locator('#rs-jours');
  await period.selectOption('90');
  await expect(period).toBeFocused();
  await expect(
    content.getByRole('heading', {
      name: /Run-off matchups missing from our records/,
    }),
  ).toBeVisible();
});
