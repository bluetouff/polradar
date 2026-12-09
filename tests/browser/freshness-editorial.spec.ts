import { expect, test } from '@playwright/test';
import review from '../../src/data/digital-reviews.json' with { type: 'json' };
import candidates from '../../src/data/candidates.json' with { type: 'json' };
import dailyUpdates from '../../src/data/daily-updates.json' with { type: 'json' };
import editorial from '../../src/data/editorial-reviews.json' with { type: 'json' };
import { dailyHistorySchema } from '../../src/lib/daily-updates.mjs';

const history = dailyHistorySchema.parse(dailyUpdates);

test('la revue numérique distingue les dossiers examinés et les textes gardent leur auteur', async ({
  page,
}) => {
  await page.goto('/numerique/candidats/#glucksmann');
  const cards = page.locator('.review-card');
  const active = candidates.filter((c) => !c.withdrawnOn);
  const reviewedOrPending = new Set([
    ...Object.keys(review.documents),
    ...review.pending,
  ]);
  expect(active.every((c) => reviewedOrPending.has(c.id))).toBe(true);
  await expect(cards).toHaveCount(active.length);
  for (const id of review.pending) {
    const pending = page.locator(`.review-card[id="${id}"]`);
    await expect(pending).toContainText('Revue documentaire à faire.');
    await expect(pending.locator('.review-docs')).toHaveCount(0);
  }
  await expect(page.locator('.review-card#ruffin')).toHaveCount(0);
  const candidate = page.locator('#glucksmann');
  await expect(candidate).toBeVisible();
  await candidate.locator('details').first().locator('summary').click();
  await expect(
    candidate
      .getByText('Projet de parti · Place publique', { exact: true })
      .first(),
  ).toBeVisible();
  await candidate.locator('.review-docs summary').click();
  await expect(
    candidate.getByRole('link', { name: /42 chantiers/ }),
  ).toBeVisible();
  await page.goto(
    '/numerique/ce-qui-changerait/donnees-personnelles/decisions-automatisees/',
  );
  await expect(
    page.locator('.law-byline').getByText('Parti socialiste', { exact: true }),
  ).toBeVisible();
  await page.goto('/numerique/ce-qui-changerait/enseignement/');
  await expect(
    page
      .getByRole('link', { name: 'Code de l’éducation, art. L. 312-9' })
      .first(),
  ).toBeVisible();
  await expect(
    page
      .locator('.law-byline')
      .getByText('Jean-François Legendre', { exact: true }),
  ).toBeVisible();
});
test('le journal publie ses six contrôles et la date réelle de la dernière exécution', async ({
  page,
}) => {
  await page.goto('/mises-a-jour/');
  await expect(page.locator('.fresh-card')).toHaveCount(6);
  const daily = history.find((run) => !run.scope)!;
  await expect(page.locator('.run-coverage')).toContainText(
    `Dernier passage quotidien (${daily.rows.length} familles)`,
  );
  await expect(page.locator('.run-coverage time')).toHaveAttribute(
    'datetime',
    daily.at,
  );
  await expect(page.locator('#last-report')).toHaveAttribute(
    'datetime',
    history[0].at,
  );
  for (const id of [
    'arcom',
    'economie',
    'veille',
    'polymarket',
    'kalshi',
    'sondages',
  ]) {
    await expect(page.locator('#journal-' + id)).toBeVisible();
    const last = history.find((run) => run.rows.some((row) => row.id === id))!;
    const run = page.locator('.daily-run').filter({
      has: page.locator('#journal-' + id),
    });
    await expect(run.locator('summary > time')).toHaveAttribute(
      'datetime',
      last.at,
    );
  }
  await expect(
    page
      .locator('.daily-run')
      .first()
      .getByRole('link', { name: 'Exécution GitHub ↗' }),
  ).toHaveAttribute('href', new RegExp('/' + history[0].run + '/attempts/'));
});
test('à 09 h 20 la veille n’est pas encore en retard au titre du passage de 8 h', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-09T08:20:00Z') });
  await page.route('**/mises-a-jour/', async (route) => {
    const response = await route.fetch();
    const html = await response.text();
    const body = html.replace(
      /<article\b[^>]*data-collection-family="veille"[^>]*>/,
      (opening) =>
        opening
          .replace(
            /data-attempted="[^"]*"/,
            'data-attempted="2026-12-08T19:30:17Z"',
          )
          .replace(/ data-succeeded="[^"]*"/, ''),
    );
    expect(body).toContain('data-attempted="2026-12-08T19:30:17Z"');
    await route.fulfill({ response, body });
  });
  await page.goto('/mises-a-jour/');
  const card = page.locator('[data-collection-family="veille"]');
  await expect(card).toHaveAttribute('data-evaluated-at', /^2026-12-09T08:20:/);
  await expect(card.locator('[data-missed-attempt]')).toBeHidden();
  await expect(card.locator('[data-missed-success] time')).toBeVisible();
  await expect(card.locator('[data-missed-success] time')).toHaveAttribute(
    'datetime',
    '2026-12-08T07:00:00.000Z',
  );
  await page.clock.fastForward(40 * 60 * 1000);
  await expect(card.locator('[data-missed-success]')).toBeHidden();
  await expect(card.locator('[data-missed-attempt] time')).toBeVisible();
  await expect(card.locator('[data-missed-attempt] time')).toHaveAttribute(
    'datetime',
    '2026-12-09T07:00:00.000Z',
  );
});

test('le comparateur et la veille partagent le dernier contrôle de la source Philippe sur les retraites', async ({
  page,
}) => {
  await page.goto(
    '/comparer/#comparaison?c=philippe%2Cmelenchon&question=retraites-conditions-depart',
  );
  const panel = page.locator('#comparaison-philippe');
  await expect(
    panel.getByText('Document à relire', { exact: false }),
  ).toBeVisible();
  await page.goto('/veille/#watch-philippe-pension');
  const source = page.locator('#watch-philippe-pension');
  await expect(
    source.getByText('Contenu à examiner', { exact: true }),
  ).toBeVisible();
  await source.getByText('Détail du contrôle', { exact: true }).press('Enter');
  await expect(
    source.getByText('Premier écart dans les relevés conservés', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    source.getByRole('link', { name: /fiches citent ce document/ }),
  ).toHaveAttribute('href', '/documents/couverture/#document=philippe-pension');
});

test.describe('journal éditorial', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 800 } });
  test('le dernier passage donne accès aux références et publications sans JavaScript', async ({
    page,
  }) => {
    await page.goto('/mises-a-jour/#revue-editoriale');
    const section = page.getByRole('region', { name: 'Recherche éditoriale' });
    const displayed = [...editorial]
      .sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt))
      .slice(0, 7);
    const latest = displayed[0];
    await expect(section.locator('#last-editorial-review')).toHaveAttribute(
      'datetime',
      latest.checkedAt,
    );
    const report = section.locator('.edition-review').first();
    if ('hosted' in latest && latest.hosted) {
      const hosted = latest.hosted as {
        run: string;
        attempt: number;
        checks: unknown[];
      };
      const hostedView = report.getByRole('region', {
        name: 'Passage sur GitHub Actions',
      });
      await expect(
        hostedView.getByRole('link', { name: 'Exécution GitHub Actions ↗' }),
      ).toHaveAttribute(
        'href',
        'https://github.com/bluetouff/polradar/actions/runs/' +
          hosted.run +
          '/attempts/' +
          hosted.attempt,
      );
      const sources = hostedView.locator('details').filter({
        has: page.locator('summary', { hasText: 'Accès aux sources' }),
      });
      await sources.locator('summary').click();
      await expect(sources.locator('li')).toHaveCount(hosted.checks.length);
    }
    if ('scope' in latest && latest.scope === 'annonces') {
      await expect(
        report.getByRole('heading', { name: 'Annonces officielles' }),
      ).toBeVisible();
      await expect(report.locator('.review-candidates')).toHaveCount(0);
      await expect(report.locator('.review-grid article')).toHaveCount(
        latest.sections.length,
      );
    }
    const completeIndex = displayed.findIndex(
      (entry) => !('scope' in entry) || entry.scope !== 'annonces',
    );
    if (completeIndex >= 0) {
      const complete = section.locator('.edition-review').nth(completeIndex);
      if (completeIndex > 0) await complete.locator(':scope > summary').click();
      await expect(
        complete.locator('.review-candidates > summary'),
      ).toContainText(String(displayed[completeIndex].candidates.length));
    }
    const references = report.locator('.review-grid article details').first();
    await references.locator('summary').click();
    await expect(references.getByRole('link').first()).toBeVisible();
    for (const item of latest.sections.flatMap((s) => s.changes))
      await expect(
        report.getByRole('link', { name: item.title, exact: true }).first(),
      ).toHaveAttribute('href', item.path);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  });
});
test('les icônes de compatibilité sont accessibles à la racine', async ({
  request,
}) => {
  for (const [url, signature] of [
    ['/favicon.ico', '00000100'],
    ['/apple-touch-icon.png', '89504e470d0a1a0a'],
    ['/apple-touch-icon-precomposed.png', '89504e470d0a1a0a'],
  ]) {
    const response = await request.get(url);
    expect(response.status(), url).toBe(200);
    expect((await response.body()).toString('hex'), url).toMatch(
      new RegExp(`^${signature}`),
    );
  }
});

test('lisibilité des encadrés et pictogrammes de partage', async ({ page }) => {
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/methode/');
    const margins = await page
      .locator('.method-grid>.panel')
      .evaluateAll((nodes) =>
        nodes.map(
          (n) =>
            n.querySelector('.eyebrow')!.getBoundingClientRect().left -
            n.getBoundingClientRect().left,
        ),
      );
    expect(Math.min(...margins)).toBeGreaterThanOrEqual(15);
    await page.goto('/transparence/');
    const note = page.locator('.repository-note');
    expect(
      await note.locator('h2').evaluate((n) => getComputedStyle(n).color),
    ).toBe('rgb(245, 251, 254)');
    expect(
      await note.evaluate((n) => parseFloat(getComputedStyle(n).paddingLeft)),
    ).toBeGreaterThanOrEqual(16);
    const logos = await page
      .locator('.page-share a')
      .evaluateAll((nodes) =>
        nodes.map((n) => getComputedStyle(n, '::before').maskImage),
      );
    expect(logos).toHaveLength(5);
    expect(new Set(logos).size).toBe(5);
    expect(logos.every((x) => x !== 'none')).toBe(true);
    for (const logo of logos) {
      const url = /^url\("(https?:\/\/[^"]+)"\)$/.exec(logo)?.[1];
      expect(url).toBeTruthy();
      const response = await page.request.get(url!);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/svg+xml');
      expect(await response.text()).toMatch(/<path\b/);
    }
  }
});
test('les encadrés de méthode gardent un retrait sur les quatre côtés', async ({
  page,
}) => {
  const panels = [
    ['/financements/', '#financing-method'],
    ['/evolution/', '#evolution-method'],
    ['/agenda/', '.visual-method'],
    ['/budget-programmes/', '.visual-method'],
    ['/temps-de-parole/', '.visual-method'],
    ['/sondages/', '.poll-method'],
    ['/marches-predictifs/', '.poll-method'],
    ['/economie/finances-publiques/', '.accounts article'],
  ];
  for (const width of [320, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, selector] of panels) {
      await page.goto(path);
      const matches = page.locator(selector);
      expect(await matches.count(), path).toBeGreaterThan(0);
      for (const panel of await matches.all()) {
        if (selector === '.visual-method')
          await panel.locator('summary').click();
        const clearance = await panel.evaluate((node) => {
          const frame = node.getBoundingClientRect();
          const children = [...node.children].map((c) =>
            c.getBoundingClientRect(),
          );
          return Math.min(
            ...children.flatMap((r) => [
              r.left - frame.left,
              frame.right - r.right,
              r.top - frame.top,
              frame.bottom - r.bottom,
            ]),
          );
        });
        expect(clearance, path + ' à ' + width + ' px').toBeGreaterThanOrEqual(
          15.9,
        );
      }
    }
  }
});
test('la page d’accueil et le budget nomment les candidats dans le filtre et le compteur', async ({
  page,
}) => {
  for (const path of [
    '/',
    '/budget-programmes/',
    '/divergences/',
    '/agenda/',
    '/numerique/',
  ]) {
    await page.goto(path);
    await expect(page.locator('main')).not.toContainText(/\bprofils?\b/i);
  }
  await page.goto('/budget-programmes/');
  await expect(page.locator('#budget-candidate option').first()).toHaveText(
    'Tous les candidats',
  );
  await page.locator('#budget-candidate').selectOption('lisnard');
  await expect(page.locator('#budget-status')).toContainText('1 candidat');
});
