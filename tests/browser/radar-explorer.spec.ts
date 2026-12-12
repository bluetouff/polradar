import { expect, test } from '@playwright/test';

const path = '/radar/explorer/';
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
  const link = page.getByRole('link', {
    name: /Édouard Philippe · − David Lisnard/,
  });
  await expect(link).toHaveText('+6,5');
  await expect(link).toHaveAttribute(
    'href',
    '/radar/enquetes/odoxa-2026-12-02/#paire-89b8f095286ad54e9a566945',
  );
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
  await page.close();
});
