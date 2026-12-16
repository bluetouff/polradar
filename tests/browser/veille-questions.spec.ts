import { expect, test } from '@playwright/test';

test('La veille filtre localement les changements et conserve les repères anciens', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/suivi/#mes-questions');
  await page.evaluate(() => {
    const reperes: [string, number[]][] = [
      ['philippe-retraites', [2, 5]],
      ['cite-duel-20261215', [1, 3]],
      ['roussel-retraites', [2]],
      ['melenchon-smic', []],
    ];
    for (const [id, indices] of reperes) {
      const el = document.querySelector<HTMLElement>(
        '[data-watch-question="' + id + '"]',
      )!;
      const champs = el.dataset.state!.split('.');
      for (const i of indices) champs[i] = '0'.repeat(64);
      const valeur = indices.length ? champs : champs.slice(0, 3);
      localStorage.setItem('polradar.questions.v1.' + id, valeur.join('.'));
    }
  });
  await page.reload();
  const root = page.locator('#mes-questions');
  const statut = root.locator('[data-watch-status]');
  const filtre = root.locator('[data-watch-filter]');
  const lignes = root.locator('[data-watch-question]:visible');
  await expect(lignes).toHaveCount(4);
  await expect(statut).toContainText('3 à relire');
  await filtre.focus();
  // La première lettre sélectionne aussi l’option sur les systèmes où la flèche ouvre le menu.
  await filtre.press('a');
  await expect(filtre).toHaveValue('verifier');
  await expect(lignes).toHaveCount(1);
  await expect(lignes).toContainText('La conclusion du Radar change');
  await expect(root.locator('[data-watch-all]')).toBeHidden();
  await filtre.selectOption('stable');
  await expect(lignes).toHaveCount(1);
  await expect(lignes).toContainText('Sans incidence');
  await lignes.locator('[data-watch-read]').press('Enter');
  await expect(statut).toBeFocused();
  await expect(statut).toContainText('2 à relire');
  await filtre.selectOption('connaitre');
  await expect(lignes).toHaveCount(1);
  await expect(lignes).toContainText('Les pièces du vote changent');
  await expect(lignes.locator('[data-watch-answer]')).toContainText('65 ans');
  expect(
    await root.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await lignes.locator('[data-watch-more]').press('Enter');
  await expect(page).toHaveURL(
    /\/questions-suivies\/philippe-retraites\/#vote$/,
  );
  await expect(page.locator('#vote')).toContainText('Édouard Philippe');
});

test('Les synthèses rapprochent les bons textes et conservent les repères de consultation', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 860 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/questions-suivies/melenchon-smic/');
    const pair = page.locator('.qs-pair');
    await expect(pair.locator('mark')).toHaveText([
      '1 400 euros net par mois',
      '1 700 euros net',
    ]);
    await expect(pair).toContainText('Consulté le');
    await expect(pair).not.toContainText('NFP');
    await expect(page.locator('#textes .qs-time')).toContainText('NFP');
    await expect(page.locator('.qs-compare summary')).toContainText(
      'Interprétation politique ouverte',
    );
    await pair.getByRole('link', { name: 'Second passage' }).press('Enter');
    await expect(page.locator('#texte-melenchon-smic-2026')).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await context.close();
  }
});
