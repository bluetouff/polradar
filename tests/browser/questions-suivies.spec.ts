import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
const index = '/questions-suivies/';
const retraite = index + 'philippe-retraites/';
const cite = 'cite-duel-20261215';
const suivi = '/suivi/#mes-questions';
const prefix = 'polradar.questions.v1.';

test('La liste rejoint chaque dossier, son état de référence et ses réserves sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 900 },
  });
  try {
    const page = await context.newPage();
    const data = await (
      await context.request.get('/api/questions-suivies.json')
    ).json();
    expect(data.dossiers.length).toBeGreaterThanOrEqual(9);
    expect(data.steps.map((s: { status: string }) => s.status)).toEqual(
      Array(8).fill('non-evalue'),
    );
    await page.goto(index);
    const paths = await page
      .locator('.qs-list a')
      .evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    for (const d of data.dossiers) {
      expect(paths).toContain(d.url);
      await page.goto(d.url);
      await expect(page.locator('.qs h1')).toHaveText(d.question);
      expect(d.mandate.status).toBe('non-evalue');
      await expect(page.locator('#mandat')).toContainText('aucune évaluation');
      if (d.answer)
        await expect(page.locator('.qs-answer')).toHaveText(d.answer);
      for (const s of d.states) {
        const href =
          s.source.id === 'nfp-2024-contrat'
            ? 'https://lfi04.fr/wp-content/uploads/2025/03/PROGRAMME-FRONT-POPULAIRE.pdf'
            : s.source.url;
        await expect(
          page.locator('#textes a').filter({ hasText: s.source.title }).first(),
        ).toHaveAttribute('href', href);
      }
      if (d.id === 'groupe-rn-aide-medicale') {
        expect(d.author).toContain('Groupe');
        expect(d.votes).toHaveLength(0);
      }
      if (d.id === 'lepen-tva-energie') {
        expect(d.votes[0].version).toBe('lepen-climat-tva-energie-v1');
        await expect(page.locator('#vote')).toContainText('fiche v1');
      }
      if (d.id === 'melenchon-autonomie')
        expect(d.qualification?.kind).not.toBe('evolution');
      if (d.id === 'philippe-retraites') {
        expect(d.votes[0].id).toBe('an14-647');
        expect(d.votes[0].actor).toBe('Édouard Philippe');
        await expect(page.locator('#vote')).toContainText(
          'ne précise pas le motif',
        );
        await expect(page.locator('.qs-speech')).toContainText('2:46');
        await expect(page.locator('#textes')).toContainText('Précision');
      }
      for (const summary of await page.locator('.qs summary').all()) {
        await summary.press('Enter');
        await expect(summary.locator('..')).toHaveAttribute('open', '');
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    }
  } finally {
    await context.close();
  }
});

test('Les rapprochements de débats ont une version exacte et un lien de retour', async ({
  page,
  request,
}) => {
  const index = await (await request.get('/api/interventions.json')).json();
  const row = index.items.find((s: { follow: unknown[] }) =>
    s.follow.some(Boolean),
  );
  expect(row.follow[0].url).toBe(retraite);
  await page.goto(row.url);
  const item = page.locator('[id="' + row.id + '"]');
  await expect(item).toBeVisible();
  await item.locator('summary').press('Enter');
  await expect(item.locator('a[href="' + retraite + '"]')).toBeVisible();
  for (const kind of [
    'programme',
    'comparisons',
    'votes',
    'figures',
    'follow',
  ]) {
    await page
      .getByRole('combobox', { name: 'Documents associés', exact: true })
      .selectOption(kind);
    const filtered = page.locator('.debate-row:visible');
    expect(await filtered.count()).toBeGreaterThan(0);
    for (const el of await filtered.all())
      expect((await el.getAttribute('data-documents'))?.split(' ')).toContain(
        kind,
      );
  }
});

test('Une question et une citation se suivent sur cet appareil, sans transmettre la sélection', async ({
  page,
  context,
}) => {
  await page.goto(retraite);
  const sent: string[] = [];
  page.on('request', (req) => sent.push(req.url()));
  await page.locator('[data-watch-action]').press('Enter');
  await expect(page.locator('[data-watch-note]')).toHaveText('Déjà lu');
  expect(sent.filter((s) => s.includes('philippe-retraites'))).toEqual([]);
  await page.goto('/radar/citations/' + cite + '/');
  await page.locator('[data-watch-action]').press('Enter');
  const second = await context.newPage();
  await second.goto(suivi);
  const watched = second.locator('[data-watch-question]:visible');
  await expect(watched).toHaveCount(2);
  await page.evaluate((k) => {
    localStorage.setItem(k, '<img src=x onerror=alert(1)>');
    localStorage.setItem('test-temoin', 'ok');
  }, prefix + cite);
  await expect(second.locator('[data-watch-status]')).toContainText(
    '1 à relire',
  );
  await expect(second.locator('[data-watch-list] img')).toHaveCount(0);
  await second.locator('[data-watch-read]:visible').press('Enter');
  await second.reload();
  await expect(second.locator('[data-watch-status]')).toContainText(
    '0 à relire',
  );
  second.once('dialog', (d) => d.accept());
  await second.locator('[data-watch-reset]').click();
  await expect(watched).toHaveCount(0);
  expect(await second.evaluate(() => localStorage.getItem('test-temoin'))).toBe(
    'ok',
  );
  await expect(page.locator('[data-watch-action]')).toHaveText('Suivre');
});
test('Le suivi bloqué laisse les pièces consultables', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Indisponible', 'SecurityError');
      },
    }),
  );
  await page.goto(retraite);
  await expect(page.locator('[data-watch-status]')).toContainText(
    'indisponible',
  );
  await expect(page.locator('[data-watch-action]')).toBeHidden();
  await expect(page.locator('#vote a').first()).toBeVisible();
});
test('Les graphiques datés et le code autonome ont les mêmes octets et les sources de la citation', async ({
  page,
  request,
  context,
  baseURL,
}) => {
  await page.setViewportSize({ width: 320, height: 840 });
  await page.goto('/presse/citations/');
  await context.grantPermissions(['clipboard-write', 'clipboard-read'], {
    origin: baseURL!,
  });
  const rows = page.locator('section[id^="cite-"]');
  const { citations } = await (
    await request.get('/api/radar/citations.json')
  ).json();
  const refs = citations
    .filter((c: { rectification: boolean }) => !c.rectification)
    .map((c: { ref: string }) => c.ref);
  expect(await rows.evaluateAll((items) => items.map((i) => i.id))).toEqual(
    refs,
  );
  await page.locator('#semaine summary').press('Enter');
  await expect(page.locator('#semaine a')).toHaveCount(citations.length);
  for (const row of await rows.all()) {
    const id = await row.getAttribute('id');
    const img = row.locator('img');
    const path = await img.getAttribute('src');
    const svg = await (await request.get(path!)).body();
    const radio = await row.locator('[data-radio]').innerText();
    await row.locator('[data-copy=radio]').click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      radio,
    );
    await row.locator('summary').first().press('Enter');
    await row.locator('[data-copy=html]').click();
    const code = await page.evaluate(() => navigator.clipboard.readText());
    expect(code).toContain('https://polradar.fr/radar/citations/' + id + '/');
    expect(code).toContain(
      'data:image/svg+xml;base64,' + svg.toString('base64'),
    );
    expect(svg.toString()).toContain('CC BY 4.0');
    const dl = page.waitForEvent('download');
    await row.getByRole('link', { name: 'Télécharger le SVG daté' }).click();
    const file = await dl;
    expect(file.suggestedFilename()).toBe(id + '.svg');
    expect(await file.failure()).toBeNull();
    expect(await readFile(await file.path())).toEqual(svg);
    const preview = await context.newPage();
    await preview.goto(path!);
    const outside = await preview.locator('text').evaluateAll((ts) =>
      ts
        .filter((t) => {
          const r = t.getBoundingClientRect();
          return r.left < 0 || r.top < 0 || r.right > 440 || r.bottom > 397;
        })
        .map((t) => t.textContent),
    );
    expect(outside).toEqual([]);
    await preview.close();
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
