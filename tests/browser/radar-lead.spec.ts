import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import fixture from '../fixtures/radar-lead.json' with { type: 'json' };

test('la date, les dernières vagues et le déclenchement ont leurs propres preuves', async ({
  page,
  request,
}) => {
  const url = '/radar/analyses/';
  const doc = await (await request.get('/api/radar/analyses.json')).json();
  const data = await (await request.get('/api/radar/explorer.json')).json();
  const paths = await (await request.get('/api/radar/parcours.json')).json();
  const { x1, y1, x2, y2 } = fixture.rows;
  data.rows = [x1, y1, x2, y2];
  data.people = ['a', 'b', 'c'].map((id) => ({ id, name: 'Test ' + id }));
  data.pairs = [];
  doc.methods = data.rows.map((r: typeof x1) => ({
    ...r,
    method: 'Test',
    wording: 'Choix ?',
    population: 'Test',
    base: 'Exprimés',
  }));
  let html = await (await request.get(url)).text();
  for (const [key, name, value] of [
    ['index', 'analyses', doc],
    ['explorer', 'explorer', data],
    ['paths', 'parcours', paths],
  ] as const) {
    value.asOf = '2026-12-12';
    const body = JSON.stringify(value);
    const digest = createHash('sha256').update(body).digest('hex');
    html = html.replace(
      new RegExp('data-' + key + '="[a-f0-9]{64}"'),
      'data-' + key + '="' + digest + '"',
    );
    await page.route('/api/radar/' + name + '.json', (route) =>
      route.fulfill({ contentType: 'application/json', body }),
    );
  }
  await page.route(url, (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }),
  );
  const storage = 'polradar.radar.alertes.v1';
  const previous = JSON.stringify([
    {
      rule: { kind: 'lead', days: 30, a: 'a', b: 'b', minimum: 2 },
      seen: 'ancien',
    },
  ]);
  await page.addInitScript(
    ([k, v]) => localStorage.setItem(k, v),
    [storage, previous],
  );
  await page.setViewportSize({ width: 320, height: 780 });
  for (const [day, state, refs] of [
    ['02', 'convergence', ['x1', 'y1']],
    ['12', 'contraire', ['x2', 'y2']],
  ] as const) {
    await page.goto(
      url +
        '#vue=alertes&regle=lead&a=a&b=b&minimum=2&jours=30&date=2026-12-' +
        day,
    );
    const read = page.locator('.ra-lead');
    await expect(read).toHaveAttribute('data-lead', state);
    await expect(read.locator('.ra-coverage dd')).toHaveText([
      '1',
      '1',
      day === '02' ? '1' : '0',
    ]);
    await expect(read).toContainText(
      (day === '02' ? '2' : '0') + ' sur 2 pour A',
    );
    const pending = page.waitForEvent('download');
    await read
      .getByRole('button', { name: 'Exporter la lecture en JSON' })
      .press('Enter');
    const value = JSON.parse(
      await readFile(await (await pending).path(), 'utf8'),
    );
    expect(value.actuel.etat).toBe(state);
    expect(
      value.actuel.groupes[0].instituts.flatMap(
        (i: { preuves: { id: string }[] }) => i.preuves.map((r) => r.id),
      ),
    ).toEqual(refs);
    expect(value.historique).toHaveLength(1);
    expect(value.historique[0].date).toBe('2026-12-02');
    expect(
      value.historique[0].preuves.map((r: { id: string }) => r.id),
    ).toEqual(['x1', 'y1']);
    expect(await page.evaluate((k) => localStorage.getItem(k), storage)).toBe(
      previous,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  }
  await page.goto(
    url +
      '#vue=alertes&regle=lead&a=a&b=b&minimum=2&jours=30&depuis=2026-12-03',
  );
  await expect(page.locator('.ra-lead')).toHaveAttribute(
    'data-lead',
    'contraire',
  );
  await expect(page.locator('#ra-body')).toContainText(
    'Historique des déclenchements · 0',
  );
  const pending = page.waitForEvent('download');
  await page
    .getByRole('button', { name: 'Exporter la lecture en JSON' })
    .click();
  const filtered = JSON.parse(
    await readFile(await (await pending).path(), 'utf8'),
  );
  expect(filtered.depuis).toBe('2026-12-03');
  expect(filtered.historique).toEqual([]);
  expect(filtered.actuel.groupes[0].contraires).toBe(2);
  await page.getByRole('link', { name: 'Voir tout l’historique' }).click();
  await expect(page.locator('#ra-body')).toContainText(
    'Historique des déclenchements · 1',
  );
  await expect(page).not.toHaveURL(/depuis=/);
});

test('la date du lien MCP borne seulement les déclenchements pour chaque règle', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/radar/explorer.json')).json();
  const url =
    '/radar/analyses/#vue=alertes&jours=30&a=melenchon&b=lisnard&regle=';
  for (const kind of ['gap', 'duel', 'claim', 'lead']) {
    await page.goto(url + kind + '&depuis=' + data.asOf);
    await expect(
      page.getByRole('link', { name: 'Voir tout l’historique' }),
    ).toBeVisible();
    await expect(page.locator('#ra-error')).toBeHidden();
    await page
      .locator('#ra-regle')
      .selectOption(kind === 'gap' ? 'claim' : 'gap');
    await expect(page).toHaveURL(new RegExp('depuis=' + data.asOf));
  }
  for (const params of [
    'gap&depuis=2026-02-31',
    'lead&depuis=2026-12-03&date=2026-12-02',
  ]) {
    await page.goto(url + params);
    await expect(page.locator('#ra-error')).toBeVisible();
    await expect(page.locator('#ra-body')).toBeEmpty();
  }
});
