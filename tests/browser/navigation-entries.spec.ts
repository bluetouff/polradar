import { test, expect } from '@playwright/test';
import votes from '../../src/data/legislative-votes.json' with { type: 'json' };
import { pageSize } from '../../src/lib/pagination';

test('le passage des portraits à la liste garde la page, les filtres et les liens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/candidats/?page=2#theme=retraites');
  const list = page.locator('[data-layout=liste]').first();
  const links = page.locator('.person:visible [data-person-link]');
  await expect(page.locator('[data-candidate-theme]')).toHaveValue('retraites');
  await expect(links).toHaveCount(pageSize);
  const hrefs = () =>
    links.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute('href')),
    );
  const before = await hrefs();
  await list.press('Enter');
  await expect(list).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#candidate-list')).toHaveAttribute(
    'data-layout',
    'liste',
  );
  expect(await hrefs()).toEqual(before);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await page.locator('button[data-layout=portraits]').press('Space');
  expect(await hrefs()).toEqual(before);
  await expect(page).toHaveURL(/page=2#theme=retraites$/);
});

test('les arcs de vote donnent les effectifs du dernier scrutin sans transformer les censures en votes ordinaires', async ({
  page,
}) => {
  await page.goto('/votes/');
  const dossiers = await page.locator('[data-vote-tab]').evaluateAll((nodes) =>
    nodes.map((node) => ({
      id: node.getAttribute('data-vote-tab'),
      texts: [...node.querySelectorAll('.vote-preview text')].map((e) =>
        e.textContent?.trim(),
      ),
      counts: [...node.querySelectorAll('.vote-preview b')].map((e) =>
        Number(e.textContent),
      ),
      arcs: [...node.querySelectorAll('.vote-preview path')].map((e) => [
        e.getAttribute('stroke-dasharray'),
        Number(e.getAttribute('stroke-dashoffset')),
      ]),
      summary: node.querySelector('.vote-preview strong')?.textContent,
    })),
  );
  expect(dossiers).toHaveLength(votes.cases.length);
  for (const dossier of dossiers) {
    const record = votes.cases.find((item) => item.id === dossier.id)!;
    const latest = record.links
      .map((link) => votes.ballots.find((b) => b.id === link.ballotId)!)
      .sort((a, b) => a.date.localeCompare(b.date))
      .at(-1)!;
    const t = latest.tally;
    if (latest.kind === 'motion-censure') {
      expect(dossier.arcs).toEqual([]);
      expect(dossier.summary).toContain(t.for + ' voix pour la motion');
    } else {
      expect(dossier.texts).toEqual([String(t.voters), 'votants']);
      expect(dossier.counts).toEqual([t.for, t.against, t.abstained]);
      expect(dossier.arcs).toEqual([
        [t.for + ' ' + t.voters, 0],
        [t.against + ' ' + t.voters, -t.for],
        [t.abstained + ' ' + t.voters, -t.expressed],
      ]);
    }
  }
});

test('le filtre du registre revient à la première page et rejette un identifiant inconnu', async ({
  page,
}) => {
  await page.goto('/votes/?page=2');
  const filter = page.locator('[data-vote-candidate]');
  const dossiers = page.locator('[data-vote-tab]:visible');
  await filter.selectOption('roussel');
  await expect(page).toHaveURL(/\/votes\/#candidat=roussel$/);
  await page.reload();
  await expect(filter).toHaveValue('roussel');
  await expect(dossiers).toHaveCount(
    votes.cases.filter((r) => r.candidate === 'roussel').length,
  );
  await expect(dossiers.first()).toContainText('Fabien Roussel');
  await page.goto('/votes/#candidat=__proto__');
  await expect(filter).toHaveValue('');
  await expect(dossiers).toHaveCount(pageSize);
});

test('isoler un scénario du Radar montre les scores exacts et ouvre le sondage correspondant', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/explorer.json')).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/radar/');
  const select = page.locator('.rf-picker select');
  const ids = await page
    .locator('#rf-lists > div:not([data-scenario="all"])')
    .evaluateAll((nodes) =>
      nodes.map((el) => el.getAttribute('data-scenario')!),
    );
  expect(ids.length).toBeGreaterThan(0);
  await expect(select).toHaveCount(ids.length > 1 ? 1 : 0);
  for (const id of ids) {
    if (ids.length > 1) await select.selectOption(id);
    const row = data.rows.find((r: { id: string }) => r.id === id);
    const list = page.locator('#rf-lists > div:visible');
    await expect(list).toHaveAttribute('data-scenario', id);
    await expect(list.locator('a').first()).toHaveAttribute('href', row.url);
    await expect(list.locator('a').last()).toHaveAttribute('href', row.source);
    const entries = list.locator('li');
    const ranked = row.results.filter(
      (r: { rank: number | null }) => r.rank != null && r.rank <= 4,
    );
    await expect(entries).toHaveCount(ranked.length);
    for (const [index, result] of ranked.entries()) {
      const entry = entries.nth(index);
      await expect(entry).toHaveAttribute('data-person', result.id);
      await expect(entry.locator('strong')).toHaveText(
        result.value.toLocaleString('fr-FR') + ' %',
      );
      await expect(entry.locator('rect').last()).toHaveAttribute(
        'width',
        String(result.value),
      );
      if (
        ranked.filter((r: { rank: number }) => r.rank === result.rank).length >
        1
      )
        await expect(entry.locator('small')).toContainText('ex æquo');
    }
  }
  if (ids.length > 1) {
    await select.selectOption('all');
    await expect(page.locator('.rf-counts')).toHaveCount(2);
    await expect(page.locator('.rf-first .rf-all')).toBeVisible();
  }
});

test('les huit entrées tiennent sur un écran étroit avec le texte doublé', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  for (const route of [
    '/candidats/',
    '/sondages/',
    '/radar/',
    '/breves/',
    '/votes/',
    '/suivi/',
    '/territoires/',
    '/recherche/',
  ]) {
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    const width = await page.evaluate(async () => {
      document.documentElement.style.setProperty(
        'font-size',
        '200%',
        'important',
      );
      await document.fonts.ready;
      return document.documentElement.scrollWidth;
    });
    expect(width, route).toBeLessThanOrEqual(320);
  }
});
