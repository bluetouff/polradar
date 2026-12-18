import { expect, test } from '@playwright/test';

const home = '/radar/parcours/';
const api = '/api/radar/parcours.json';
const current = 'ifop-2026-12-10-10423-p3';
test('Deux tours, égalité sans attribution et second score sur téléphone', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(home + '#vue=chemins&ref=' + current);
    const lines = page.locator('.rp-track');
    await expect(lines).toHaveCount(2);
    await expect(lines.first()).toContainText('67 %');
    await expect(lines.last()).toContainText('18,5 %');
    await expect(page.locator('.rp-route a[href$="#page=17"]')).toBeVisible();
    const gaps = page.locator('[data-view=ecarts]');
    await gaps.focus();
    await page.evaluate(() =>
      window.dispatchEvent(new HashChangeEvent('hashchange')),
    );
    await expect(gaps).toBeFocused();
    for (const v of [
      'chemins',
      'ecarts',
      'verifier',
      'suivi',
      'reports',
      'retrait',
      'integrer',
    ]) {
      const link = page.locator('[data-view=' + v + ']');
      await link.press('Enter');
      await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(link).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
  }
  await page.goto(home + '#vue=chemins&ref=opinionway-2026-12-10-10424-p15');
  await expect(page.locator('.rp-callout')).toContainText('Égalité');
  await expect(page.locator('.rp-route')).toHaveCount(0);
  await page
    .getByRole('link', { name: 'Écart pour la deuxième place' })
    .click();
  await expect(page.locator('.rp-margin')).toHaveText('Égalité');
  await expect(page.locator('.rp-gap')).toContainText('David Lisnard');
  expect(errors).toEqual([]);
});
test('Déclaration locale, refus sûr, contre-exemples et lien rejouable', async ({
  page,
}) => {
  await page.goto(home + '#vue=verifier&jours=0');
  const input = page.locator('#rp-sentence');
  await expect(input).toBeVisible();
  const sent: string[] = [];
  page.on('request', (req) =>
    sent.push(req.url() + ' ' + (req.postData() ?? '')),
  );
  await input.fill('Lisnard est toujours qualifié au second tour <img src=x>');
  await input.press('Enter');
  await expect(page.locator('#rp-alert')).toContainText('non reconnue');
  await expect(page.locator('#rp-result')).toBeHidden();
  await expect(page.locator('#rs-filters img')).toHaveCount(0);
  await input.fill('Lisnard est systématiquement qualifié au second tour');
  await input.press('Enter');
  await expect(page.locator('#rp-verdict')).toHaveText(
    'Contredit par les résultats',
  );
  await expect(page.locator('#rp-verdict')).toBeFocused();
  expect(page.url()).toContain('candidat=lisnard');
  expect(page.url()).not.toContain('qualifi');
  expect(sent.some((u) => u.includes('qualifi'))).toBeFalsy();
  await expect(page.locator('#rp-result details[open]').first()).toContainText(
    'Hors des deux premiers',
  );
  await page.reload();
  await expect(page.locator('#rp-verdict')).toContainText('Contredit');
  await page.locator('#rp-frequence').selectOption('parfois');
  await expect(page.locator('#rp-verdict')).toContainText('Vérifié');
  await expect(page.locator('#rp-frequence')).toBeFocused();
});
test('Les retraits correspondent exactement aux listes publiées, les reports conservent les groupes', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  await page.goto(
    home + '#vue=retrait&ref=' + current + '&sans=retailleau,attal',
  );
  await expect(page.locator('.rp-comparison')).toContainText('David Lisnard');
  await expect(
    page.locator('.rp-comparison tr').filter({ hasText: 'David Lisnard' }),
  ).toContainText('+1 pt');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.locator('#rp-out-lepen').check();
  await expect(page.locator('#rp-out-lepen')).toBeFocused();
  await expect(page.locator('.rp-callout')).toContainText('Aucun score');
  await expect(page.locator('.rp-comparison')).toHaveCount(0);
  await page.goto(home + '#vue=reports&ref=odoxa-commission-9925-p26');
  await expect(page.locator('.rp-transfer')).toHaveCount(5);
  await expect(page.locator('.rp-transfer').nth(2)).toContainText('n.d.');
  await expect(page.locator('.rp-transfer').nth(1)).toContainText(
    'Philippe Poutou',
  );
  await page.locator('#rp-ref').selectOption('odoxa-commission-10167-p3-q4');
  await expect(page.locator('#rp-result a[href$="#page=30"]')).toBeVisible();
});
test('Suivi depuis le journal, versions bilingues et contrôle des graphiques', async ({
  page,
  request,
}) => {
  const doc = await (await request.get(api)).json();
  const followed = doc.followups.find(
    (f: { status: string }) => f.status === 'inverse',
  );
  await page.goto('/radar/signaux/#vue=journal&signal=' + followed.id);
  await page
    .locator('#rs-content')
    .getByRole('link', { name: 'Évolution du signal' })
    .first()
    .click();
  await expect(page.locator('#rp-result .rp-status')).toContainText('Inversé');
  await expect(page.locator('details[open] .rp-step').first()).toBeVisible();
  await page.goto('/en/radar/paths/#vue=verifier');
  await page.locator('#rp-sentence').fill('Lisnard always reaches the run-off');
  await page.locator('#rp-sentence').press('Enter');
  await expect(page.locator('#rp-verdict')).toHaveText(
    'Contradicted by the results',
  );
  await page.goto(doc.graphics[0].check);
  await expect(page.locator('.rp-callout')).toContainText('inchangées');
  const chart = page.locator('.rp-publication').first();
  await expect(chart.locator('textarea').first()).toHaveValue(
    /<img src="https:\/\/polradar\.fr\/radar\/parcours\/chemins\.svg"/,
  );
  await expect(chart.locator('textarea').last()).toHaveValue(
    /data:image\/svg\+xml;base64,/,
  );
  await chart.locator('.rp-watch').click();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Ne plus suivre' }),
  ).toBeVisible();
  await page.evaluate(() => {
    const k = 'polradar.radar.parcours.v1';
    const data = JSON.parse(localStorage.getItem(k)!);
    data[0].stamp = '0'.repeat(24);
    localStorage.setItem(k, JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator('#rp-alert')).toContainText('revérifier');
  await page.getByRole('button', { name: 'Ne plus suivre' }).click();
  await expect(page.locator('#rp-alert')).toBeHidden();
  for (const path of [home, '/en/radar/paths/'])
    for (const key of ['chemins', 'ecarts']) {
      await page.goto(path + key + '.svg');
      expect(
        await page.evaluate(() => {
          const root = document.querySelector('svg')!;
          const { width, height } = root.viewBox.baseVal;
          return [...root.querySelectorAll('text')].every((node) => {
            const b = node.getBBox();
            return (
              b.x >= 0 &&
              b.y >= 0 &&
              b.x + b.width <= width &&
              b.y + b.height <= height
            );
          });
        }),
      ).toBeTruthy();
    }
});
test('Données décalées et navigation sans script gardent graphiques et sources', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.route('**' + api, (route) =>
    route.fulfill({ json: { version: 1 } }),
  );
  await page.goto(home);
  await expect(page.locator('#rp-alert')).toContainText('indisponibles');
  await expect(page.locator('.rp-publication img').first()).toBeVisible();
  const noJS = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const staticPage = await noJS.newPage();
    await staticPage.goto(home);
    await expect(staticPage.locator('.rp-publication img')).toHaveCount(2);
    await expect(
      staticPage.locator('.rp-publication a[href*="#page="]').first(),
    ).toBeVisible();
    await expect(staticPage.locator('#radar-paths .rs-tabs')).toBeHidden();
  } finally {
    await noJS.close();
  }
});
