import { test, expect } from '@playwright/test';

import { instituteGroups, scope } from '../../src/lib/radar/analysis.mjs';

const analyses = '/radar/analyses/#vue=';

test('Un changement de liste, de vague ou de période conserve une comparaison partageable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(analyses + 'instituts&jours=0');
  const left = page.locator('#ra-gauche'),
    right = page.locator('#ra-droite');
  const check = async () => {
    await expect(page.locator('#ra-error')).toBeHidden();
    await expect(page.locator('#ra-body table')).toContainText('B − A');
    const filters = new URLSearchParams(new URL(page.url()).hash.slice(1));
    for (const id of ['liste', 'gauche', 'droite']) {
      expect(filters.get(id)).toBe(
        await page.locator('#ra-' + id).inputValue(),
      );
    }
    expect(await left.inputValue()).not.toBe(await right.inputValue());
  };
  await left.selectOption(await right.inputValue());
  await check();
  await page.locator('#ra-liste').selectOption({ index: 1 });
  await check();
  await page.locator('#ra-liste').selectOption({
    index: (await page.locator('#ra-liste option').count()) - 1,
  });
  const { rows, asOf } = await (
    await page.request.get('/api/radar/explorer.json')
  ).json();
  const groups = instituteGroups(scope(rows, asOf, 7));
  const checkWeek = async () => {
    await expect(page.locator('#ra-jours')).toHaveValue('7');
    if (groups.length) return check();
    await expect(page.locator('#ra-error')).toBeHidden();
    await expect(page.locator('#ra-body')).toContainText(
      '0 listes de candidatures identiques testées par plusieurs instituts',
    );
    await expect(
      page.locator('#ra-body table, #ra-liste, #ra-gauche, #ra-droite'),
    ).toHaveCount(0);
    expect(
      Object.fromEntries(
        new URLSearchParams(new URL(page.url()).hash.slice(1)),
      ),
    ).toEqual({ vue: 'instituts', jours: '7' });
  };
  await page.locator('#ra-jours').selectOption('7');
  await checkWeek();
  await page.reload();
  await checkWeek();
  await page.locator('#ra-jours').selectOption('0');
  await check();
  await page.goto(analyses + 'instituts&jours=0&gauche=inconnue');
  await expect(page.locator('#ra-error')).toContainText(
    'Sélection introuvable',
  );
  await expect(page.locator('#ra-body')).toBeEmpty();
});

test('Changer de duo ne conserve que les filtres encore possibles et les alertes ont une fenêtre valide', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(analyses + 'robustesse&jours=0');
  const only = page.locator('#ra-only');
  const [id] = await only.selectOption({ index: 2 });
  const { rows } = await (await request.get('/api/radar/explorer.json')).json();
  const tested = rows
    .find((r: { id: string }) => r.id === id)
    .results.map((s: { id: string }) => s.id);
  const a = page.locator('#ra-a');
  const absent = await a
    .locator('option')
    .evaluateAll(
      (opts, ids) =>
        opts
          .map((o) => (o as HTMLOptionElement).value)
          .find((value) => !ids.includes(value)),
      tested,
    );
  expect(absent).toBeTruthy();
  await a.selectOption(absent!);
  await expect(only).toHaveValue('');
  await expect(page.locator('#ra-error')).toBeHidden();
  await page.reload();
  await expect(a).toHaveValue(absent!);
  await expect(page.locator('#ra-error')).toBeHidden();
  await only.selectOption('repeated');
  await a.selectOption('melenchon');
  await expect(only).toHaveValue('repeated');
  await page.goto(analyses + 'face&jours=0');
  const link = page.locator('[data-ra=alertes]');
  await expect(link).toHaveAttribute('href', /jours=30/);
  await expect(
    page.locator('#ra-body a[href*="vue=alertes"]').first(),
  ).toHaveAttribute('href', /jours=30/);
  await link.press('Enter');
  await expect(page.locator('#ra-jours')).toHaveValue('30');
  await expect(page.locator('.ra-lead')).toBeVisible();
  await expect(page.locator('#ra-error')).toBeHidden();
});

test('Un filtre connu hors sélection conserve son sens et un identifiant inconnu bloque la lecture', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const base = analyses + 'robustesse&jours=7&a=melenchon&b=lisnard';
  const id = 'odoxa-2026-12-02-philippe-lisnard';
  const filters = '&institut=Odoxa&enquete=odoxa-2026-12-02';
  await page.goto(base + filters);
  const before = page
    .locator('.ra-halves table')
    .first()
    .locator('tr')
    .last()
    .locator('td')
    .first();
  const after = page
    .locator('.ra-halves table')
    .last()
    .locator('tr')
    .last()
    .locator('td')
    .first();
  await expect(page.locator('#ra-institut')).toHaveValue('Odoxa');
  await expect(page.locator('#ra-enquete')).toHaveValue('odoxa-2026-12-02');
  await expect(page.locator('#ra-error')).toBeHidden();
  await expect(page.locator('#ra-institut option:checked')).toContainText(
    'hors sélection',
  );
  await expect(page.locator('#ra-enquete option:checked')).toContainText(
    'hors sélection',
  );
  await expect(after).toHaveText(await before.innerText());
  await page.goto(base + filters + '&only=' + id);
  await expect(page.locator('#ra-only')).toHaveValue(id);
  await expect(page.locator('#ra-error')).toBeHidden();
  await expect(page.locator('#ra-only option:checked')).toContainText(
    'hors sélection',
  );
  await expect(after).toHaveText('0');
  await page.reload();
  await expect(page.locator('#ra-only')).toHaveValue(id);
  await expect(after).toHaveText('0');
  for (const field of ['institut', 'enquete', 'only']) {
    await page.goto(base + '&' + field + '=identifiant-inconnu');
    await expect(page.locator('#ra-error')).toContainText(
      'Sélection introuvable',
    );
    await expect(page.locator('#ra-body')).toBeEmpty();
  }
});

test('Radar mobile, ouvrir une analyse et corriger ses paramètres au clavier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/radar/');
  await page.locator('nav.intentions a[href*="vue=face"]').press('Enter');
  const settings = page.locator('.ra-settings summary');
  await expect(settings).toContainText('30 jours');
  await expect(page.locator('#ra-jours')).toBeHidden();
  await settings.press('Enter');
  await page.locator('#ra-jours').selectOption('90');
  await expect(page.locator('#ra-jours')).toBeFocused();
  await settings.press('Enter');
  await expect(settings).toContainText('90 jours');
  await page.reload();
  await expect(settings).toContainText('90 jours');
  await page.goBack();
  await expect(page.locator('nav.intentions a')).toHaveCount(4);
  await page.locator('.rb-options summary').press('Enter');
  await expect(page.locator('.rb-index a[href*="vue=veille"]')).toBeVisible();
  await page.goto('/radar/analyses/#vue=lecture&enquete=inconnue');
  await expect(page.locator('#ra-error')).toContainText(
    'Sélection introuvable',
  );
  await expect(page.locator('#ra-body')).toBeEmpty();
});

test('Les liens sans JavaScript ne présentent pas un exemple comme la sélection', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    for (const path of [
      '/studio/#exemple',
      '/comparer/#comparaison?c=a,b',
      '/radar/analyses/#vue=alertes',
      '/radar/parcours/#vue=reports',
      '/radar/signaux/#vue=journal',
      '/radar/explorer/#vue=date',
    ]) {
      await page.goto(path);
      await expect(
        page
          .locator('main .notice')
          .filter({ hasText: /sélection du lien/i })
          .first(),
      ).toBeVisible();
    }
  } finally {
    await page.close();
  }
});
