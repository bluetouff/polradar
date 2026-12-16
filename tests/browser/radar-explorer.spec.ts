import { expect, test, type Page } from '@playwright/test';

const path = '/radar/explorer/';
async function checkLisnardComparisons(page: Page, english = false) {
  const base = english ? '/en/radar/surveys/' : '/radar/enquetes/';
  const month = english ? 'Dec' : 'déc.';
  for (const [label, change, target] of [
    [
      `Odoxa · 3 ${month} 2026`,
      english ? '+6.5' : '+6,5',
      'odoxa-2026-12-02/#paire-89b8f095286ad54e9a566945',
    ],
    [
      `Elabe · 11 ${month} 2026`,
      '+6',
      'elabe-2026-12-10/#paire-317510528501a8f6b72eb524',
    ],
  ]) {
    const link = page.getByRole('link', {
      name: 'Édouard Philippe · − David Lisnard · ' + label,
    });
    await expect(link).toHaveText(change);
    await expect(link).toHaveAttribute('href', base + target);
  }
}

test('une question ouvre une recherche reproductible sans requête nominative', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/radar/');
  const input = page.locator('#radar-question');
  await input.fill('Qui a testé Attal sans Philippe ?');
  await input.press('Enter');
  await expect(page.locator('#rx-results h2')).toBeInViewport();
  expect(page.url()).toContain('avec=attal&sans=philippe');
  expect(requests.filter((url) => url.includes('?q='))).toEqual([]);
  const scenario = page.locator('.rx-item details').first();
  await scenario.locator('summary').press('Enter');
  await expect(scenario.locator('.rx-scores')).toContainText('Gabriel Attal');
  await expect(scenario.locator('.rx-scores')).not.toContainText(
    'Édouard Philippe',
  );
  await expect(scenario.locator('a').first()).toHaveAttribute(
    'href',
    /^https:\/\/.+#page=\d+/,
  );
  await page.locator('.rx-panel > summary').press('Enter');
  await page
    .getByRole('button', { name: 'Indifférent pour Gabriel Attal' })
    .click();
  await expect(page.locator('#rx-person')).toBeFocused();
  expect(page.url()).not.toContain('avec=');
  await page.goBack();
  await expect(page.locator('.rx-panel > summary')).toContainText(
    'Gabriel Attal',
  );
  await page.locator('#radar-question').fill('Comment lire les chiffres ?');
  await page.locator('#radar-question').press('Enter');
  await expect(page.locator('#rx-alert')).toContainText('non reconnue');
  await expect(page.locator('#rx-results')).toBeEmpty();
});

test('la matrice donne accès aux deux listes et le classement distingue égalités et duels', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 840 });
  await page.goto(path + '#vue=sensibilite');
  await checkLisnardComparisons(page);
  await page.locator('#rx-type').selectOption('multiple');
  await page.getByRole('button', { name: 'Suivantes' }).click();
  await expect(page.locator('.rx-matrix thead th').nth(1)).toHaveText('6');
  await page
    .locator('#radar-question')
    .fill('Philippe arrive-t-il au second tour ?');
  await page.locator('#radar-question').press('Enter');
  await expect(page.locator('.rx-summary')).toContainText('cas indécis');
  await page.locator('#rx-top').selectOption('incertain');
  await expect(page.locator('.rx-rank').first()).toContainText('Indécis');
  await expect(
    page.locator('#rx-results a[href*="tour=second"]').first(),
  ).toBeVisible();
  await page.goto(
    path + '#vue=scenarios&tour=second&avec=attal,philippe,bardella',
  );
  await expect(page.locator('#rx-results h2')).toHaveText(
    'Aucune liste exacte',
  );
  await expect(page.locator('.rx-miss').first()).toBeVisible();
});

test('veille locale sans abonnement, marquage et effacement depuis Mon suivi', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.goto(path + '#vue=scenarios&tour=second&avec=philippe,lepen');
  await page.getByRole('button', { name: 'Suivre ce duel' }).click();
  await expect(page.locator('.rx-watch')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.rx-watch')).toContainText('Édouard Philippe');
  await page.evaluate(() => {
    const key = 'polradar.radar.watch.v1';
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved[0].seen = [];
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Marquer comme lu' }).click();
  await expect(page.locator('.rx-watch')).toContainText('0 résultat nouveau');
  await page.goto('/suivi/');
  await expect(page.locator('[data-radar-count]')).toHaveText('(1)');
  await page.locator('#follow-clear').click();
  await expect(page.locator('[data-radar-count]')).toBeEmpty();
  await page.goto(path + '#vue=veille');
  await expect(page.locator('#rx-results')).toContainText('Aucune veille');
});

test('relecture historique et lecture à petite largeur', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 730 });
  await page.goto(path + '#vue=date&date=2026-12-07');
  const slider = page.locator('#rx-slider');
  await slider.press('ArrowRight');
  await expect(page.locator('#rx-date')).toHaveValue('2026-12-08');
  await expect(page.locator('.rx-item summary').first()).toContainText(
    '8 déc. 2026',
  );
  await slider.press('ArrowLeft');
  await expect(page.locator('#rx-date')).toHaveValue('2026-12-07');
  await page.locator('#rx-date').fill('2025-01-03');
  await expect(page.locator('.rx-frozen')).toContainText(
    'Aucune édition figée',
  );
  for (const view of [
    'scenarios',
    'sensibilite',
    'classement',
    'veille',
    'date',
  ]) {
    await page.locator('[data-view=' + view + ']').click();
    await expect(page.locator('[data-view=' + view + ']')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
});

test('les tableaux paginés restent accessibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  await page.goto(path);
  await page.locator('#rx-static summary').first().press('Enter');
  await expect(
    page.locator('#rx-static details').first().getByRole('link'),
  ).toBeVisible();
  await page.goto('/en/radar/explorer/');
  await page.locator('#rx-static summary').first().press('Enter');
  await expect(
    page
      .locator('#rx-static details')
      .first()
      .getByRole('link', { name: 'Original results table' }),
  ).toBeVisible();
  await page.close();
});

test('English Radar supports keyboard searches, survey links and all five views at narrow widths', async ({
  page,
  request,
}) => {
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/en/radar/');
  const field = page.getByRole('searchbox', {
    name: 'Ask a question about the polls',
  });
  await field.fill('Which polls tested Attal without Philippe?');
  await field.press('Enter');
  await expect(page).toHaveURL(
    /\/en\/radar\/explorer\/#vue=scenarios&avec=attal&sans=philippe/,
  );
  expect(requests.filter((url) => url.includes('?q='))).toEqual([]);
  const first = page.locator('.rx-item details').first();
  await first.locator('summary').press('Enter');
  await expect(
    first.getByRole('link', { name: 'Poll details' }),
  ).toHaveAttribute('href', /^\/en\/polls\/[^/]+\/#/);
  await expect(first.locator('.rx-scores')).toContainText('Gabriel Attal');
  await expect(first.locator('.rx-scores')).not.toContainText(
    'Édouard Philippe',
  );
  await field.fill('Does Philippe make the run-off?');
  await field.press('Enter');
  await expect(page.locator('.rx-summary')).toContainText('inconclusive');
  await page.locator('#rx-top').selectOption('incertain');
  await expect(page.locator('.rx-rank').first()).toContainText('Inconclusive');
  await page.locator('[data-view=sensibilite]').click();
  await checkLisnardComparisons(page, true);
  await page.locator('[data-view=date]').click();
  await page.locator('#rx-date').fill('2026-12-07');
  const slider = page.locator('#rx-slider');
  await slider.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuetext', '8 Dec 2026');
  const response = await request.get('/api/radar/explorer.json');
  expect(response.ok()).toBe(true);
  const { archives } = (await response.json()) as {
    archives: { id: string; available: string; asOf: string }[];
  };
  const edition = archives.find(
    (row) => row.available <= '2026-12-08' && row.asOf <= '2026-12-08',
  );
  const frozen = page.locator('.rx-frozen');
  if (edition) {
    const href = '/en/radar/editions/' + edition.id + '/';
    await expect(frozen.getByRole('link')).toHaveAttribute('href', href);
    expect((await request.get(href)).ok()).toBe(true);
  } else {
    await expect(frozen.locator('a')).toHaveCount(0);
    await expect(frozen).toHaveText(
      'There is no verified archive for this date. Only the reconstructed view is available.',
    );
  }
  for (const view of [
    'scenarios',
    'sensibilite',
    'classement',
    'veille',
    'date',
  ]) {
    await page.locator('[data-view=' + view + ']').click();
    await expect(page.locator('[data-view=' + view + ']')).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  }
  await field.fill('How do I read a poll?');
  await field.press('Enter');
  await expect(page.locator('#rx-alert')).toContainText('couldn’t interpret');
  await expect(field).toBeFocused();
});
test('Saved poll searches retain their read status across languages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 850 });
  await page.goto(
    '/en/radar/explorer/#vue=scenarios&tour=second&avec=philippe,lepen',
  );
  await page.getByRole('button', { name: 'Follow this matchup' }).click();
  await expect(page.locator('.rx-watch')).toContainText(
    '0 new or updated results',
  );
  await page.goto('/en/watchlist/');
  await expect(page.locator('[data-radar-count]')).toHaveText('(1)');
  await page.goto('/radar/explorer/#vue=veille');
  await expect(page.locator('.rx-watch')).toContainText('0 résultat nouveau');
  await page.goto('/en/radar/explorer/#vue=veille');
  await page.getByRole('button', { name: 'Remove from watchlist' }).click();
  await expect(page.locator('#rx-results')).toContainText(
    'Your poll watchlist is empty',
  );
});
test('English poll data keep the same results, cutoffs and tracked changes', async ({
  request,
}) => {
  const fr = await (await request.get('/api/radar/explorer.json')).json();
  const en = await (await request.get('/en/radar/explorer/data.json')).json();
  expect(en.asOf).toBe(fr.asOf);
  for (const key of ['rows', 'changes', 'archives', 'pairs', 'events']) {
    expect(en[key]).toHaveLength(fr[key].length);
    for (const [i, row] of en[key].entries()) {
      const original = fr[key][i];
      const expected = { ...original };
      if ('title' in original) {
        expect(row.title).toBeTruthy();
        expected.title = row.title;
      }
      if ('url' in original) {
        expect(row.url).toMatch(/^\/en\//);
        expected.url = row.url;
      }
      expect(row).toEqual(expected);
    }
  }
});
