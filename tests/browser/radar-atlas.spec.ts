import { test, expect } from '@playwright/test';
import { atlas } from '../../src/lib/radar/atlas.mjs';
import { buildIndicators } from '../../src/lib/radar/indicators.mjs';

const path = '/radar/bascules/';
test('Le raccourci de la carte ouvre la paire d’enquêtes annoncée', async ({
  page,
  request,
}) => {
  const doc = await (await request.get('/api/radar/comprendre.json')).json();
  const { pivots } = atlas(doc);
  const eligible = pivots.filter(
    (p) =>
      p.total === 2 &&
      p.rows.length === 2 &&
      p.rows.every((row: { graph: unknown }) => row.graph),
  );
  await page.goto('/radar/');
  const link = page.locator('.rb-map a[href^="/radar/bascules/#pivot="]');
  await expect(link).toHaveCount(eligible.length ? 1 : 0);
  if (!eligible.length) return;
  const href = await link.getAttribute('href');
  const pivot = eligible.find((p) => path + '#pivot=' + p.id === href);
  expect(pivot).toBeDefined();
  await expect(link).toContainText(pivot!.name);
  await expect(link.locator('span')).toHaveText(
    pivot!.rows.map(
      (r: { a: { institut: string }; change: boolean | null }) =>
        r.a.institut +
        ' · ' +
        (r.change ? 'Le deuxième change' : 'Même deuxième'),
    ),
  );
  await link.press('Enter');
  await expect(page).toHaveURL((url) => url.pathname + url.hash === href);
  await expect(page.locator('[data-choice][aria-current]')).toHaveAttribute(
    'data-choice',
    pivot!.id,
  );
  await expect(page.locator('[data-pivot]:visible')).toHaveCount(1);
  await expect(page.locator('[data-pivot]:visible')).toHaveAttribute(
    'data-pivot',
    pivot!.id,
  );
  await expect(page.locator('.ba-track:visible')).toHaveCount(2);
});

test('Bascules, chaque courbe aboutit au même nom sans traverser les scores', async ({
  page,
  request,
}) => {
  const doc = await (await request.get('/api/radar/comprendre.json')).json();
  const { pivots } = atlas(doc);
  await page.goto(path);
  await expect(page.locator('[data-choice]')).toHaveCount(pivots.length);
  if (!pivots.length) {
    await expect(page.locator('[data-mode=pivot]')).toContainText('Aucun cas');
    return;
  }
  await page.evaluate(() => document.fonts.ready);
  for (const p of pivots) {
    const button = page.locator('[data-choice="' + p.id + '"]');
    await button.press('Enter');
    await expect(button).toHaveAttribute('aria-current', 'true');
    await expect(button).toBeFocused();
    const panel = page.locator('[data-pivot="' + p.id + '"]');
    await expect(panel.locator('.ba-race')).toHaveCount(p.rows.length);
    const urls = await panel
      .locator('.ba-sides a')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href')));
    expect(urls).toEqual(
      p.rows.flatMap((r: { a: { source: string }; b: { source: string } }) => [
        r.a.source,
        r.b.source,
      ]),
    );
    await expect(panel.locator('.ba-track')).toHaveCount(
      p.rows.filter((r: { graph: unknown }) => r.graph).length,
    );
    for (const width of [320, 390, 768, 944, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const offsets = await panel.evaluate((section) => {
        const d = [document.documentElement.scrollWidth - innerWidth];
        for (const track of section.querySelectorAll('.ba-track')) {
          const [a, b] = track.querySelectorAll('ol');
          const svg = track.querySelector('svg')!.getBoundingClientRect();
          d.push(
            a.getBoundingClientRect().right - svg.left,
            svg.right - b.getBoundingClientRect().left,
          );
          for (const [index, path] of Array.from(
            track.querySelectorAll<SVGPathElement>('.ba-first,.ba-next'),
          ).entries()) {
            const left = a.children[index] as HTMLElement;
            const right = b.querySelector(
              'li[data-line="' + left.dataset.line + '"]',
            )!;
            if (
              left.querySelector('b')!.textContent !==
              right.querySelector('b')!.textContent
            )
              throw Error('Mauvais nom');
            for (const [li, len] of [
              [left, 0],
              [right, path.getTotalLength()],
            ] as const) {
              const point = path
                .getPointAtLength(len)
                .matrixTransform(path.getScreenCTM()!);
              const rect = li.getBoundingClientRect();
              d.push(
                Math.abs(point.y - rect.y - rect.height / 2),
                li.scrollWidth - li.clientWidth,
              );
            }
          }
        }
        return d;
      });
      expect(Math.max(...offsets), p.name + ' à ' + width + ' px').toBeLessThan(
        1.6,
      );
    }
  }
});
test('Les cinq indicateurs correspondent à l’export, le lien daté refuse une autre édition', async ({
  page,
  request,
}) => {
  const reg = await (await request.get('/api/radar/comprendre.json')).json();
  const model = await (await request.get('/api/radar/indicateurs.json')).json();
  expect(model).toEqual(buildIndicators(reg));
  if (!model.candidats.length) {
    await page.goto(path);
    await expect(page.locator('[data-person]')).toHaveCount(0);
    return;
  }
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/radar/');
  const indicators = page.locator(
    '.rb-map a[href^="/radar/bascules/#candidat="]',
  );
  await expect(indicators).toHaveAccessibleName(/Stabilité du classement/);
  await indicators.press('Enter');
  const select = page.locator('#ba-person');
  await expect(select).toBeVisible();
  for (const c of model.candidats) {
    await select.selectOption(c.id);
    const selected = page.locator('[data-person]:visible');
    await expect(selected.locator('h2')).toHaveText(c.nom);
    await expect(selected.locator('.ba-strips span')).toHaveCount(
      c.stabilite.listes.total,
    );
    await expect(selected.locator('.ba-findings summary')).toHaveCount(4);
    if (c.sensibilite.paires > 0) {
      const current = selected.locator('.ba-findings details').first();
      await current.locator('summary').press('Enter');
      await expect(
        current.locator('[data-sensitivity-coverage]'),
      ).toContainText(c.sensibilite.enquetes + ' enquête');
      const value = c.sensibilite.pivots[0].amplitudes[0].points;
      await expect(
        current.locator('.ba-check a[href*="edition="]').first(),
      ).toContainText(
        value === null
          ? 'Écart de score indéterminé'
          : value.toLocaleString('fr-FR') + ' point',
      );
      await current.locator('summary').press('Enter');
    }
    const args = JSON.parse(await selected.locator('textarea').inputValue());
    expect(args.arguments).toEqual({
      mode: 'synthese',
      vue: 'indicateurs',
      candidat: c.id,
      expectedRevision: model.sourceCommit,
    });
  }
  const profile = page.locator('[data-person]:visible');
  await profile.locator('[data-pin]').press('Enter');
  await expect(page).toHaveURL((url) =>
    url.hash.endsWith('edition=' + model.sourceCommit),
  );
  await page.reload();
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  for (const row of await profile.locator('summary').all())
    await row.press('Enter');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(1);
  await page.goto(
    path + '#candidat=' + model.candidats[0].id + '&edition=' + '0'.repeat(40),
  );
  await expect(page.locator('.ba [role=alert]')).toBeVisible();
  await expect(profile).toHaveCount(0);
  await page.goBack();
  await expect(profile).toHaveCount(1);
});
test('Sans script la carte conserve les liens de preuves et toutes les lectures', async ({
  browser,
  baseURL,
  request,
}) => {
  const doc = await (await request.get('/api/radar/comprendre.json')).json();
  const { pivots } = atlas(doc);
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 800 },
  });
  try {
    const page = await context.newPage();
    await page.goto(path);
    await expect(page.locator('[data-person]:visible')).toHaveCount(
      buildIndicators(doc).candidats.length,
    );
    await expect(page.locator('[data-pivot]:visible')).toHaveCount(
      pivots.length,
    );
    await expect(
      page.locator('.ba-race footer a:first-child:visible'),
    ).toHaveCount(pivots.flatMap((p) => p.rows).length);
  } finally {
    await context.close();
  }
});
test('Depuis le journal, la lecture datée rejoint le bon constat', async ({
  page,
  request,
}) => {
  const memory = await (await request.get('/api/radar/memoire.json')).json();
  await page.goto('/radar/signaux/#vue=journal&jours=30');
  await expect(page.locator('#rs-content h2')).toContainText('Journal');
  const first = memory.journal.find(
    (r: { date: string }) =>
      Date.parse(memory.asOf) - Date.parse(r.date) < 30 * 86400000,
  );
  const list = page.locator('.rs-replay');
  if (!first) {
    await expect(list).toHaveCount(0);
    return;
  }
  const a = list.locator('a[href$="' + first.id + '"]');
  await a.press('Enter');
  await expect(page.locator('#' + first.id + ' summary')).toBeFocused();
  await expect(page.locator('#rm-person')).toHaveValue(first.candidat);
});
