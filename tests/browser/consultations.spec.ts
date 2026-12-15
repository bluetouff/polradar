import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test('la consultation et les liens profonds fonctionnent sans script', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 680 },
  });
  await page.goto('/consultations/');
  await expect(page.locator('.cq-tools')).toBeHidden();
  await expect(page.locator('.cq-group')).toHaveCount(8);
  await expect(page.locator('.cq-group article')).toHaveCount(24);
  const first = page.locator('#otre-recharge-philippe');
  await expect(first).toContainText('3 ans plus tôt');
  await expect(first.locator('.cq-links a').first()).toHaveAttribute(
    'href',
    /\.pdf#page=3$/,
  );
  await first.locator('summary').press('Enter');
  await expect(first.locator('.cq-follow p')).toBeVisible();
  await expect(page.locator('link[hreflang="en"]').first()).toHaveAttribute(
    'href',
    'https://polradar.fr/en/consultations/',
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.close();
});

test('filtres au clavier, lien partageable et récupération après une sélection vide', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 745 });
  await page.goto('/consultations/');
  const panel = page.locator('.cq-tools summary');
  await expect(panel).toBeVisible();
  await expect(page.locator('select[name="org"]')).toBeHidden();
  await panel.press('Enter');
  await page.keyboard.press('Tab');
  const org = page.locator('select[name="org"]');
  await expect(org).toBeFocused();
  await org.selectOption('singa');
  const shown = page.locator('.cq-group article:visible');
  await expect(shown).toHaveCount(6);
  await page.locator('select[name="sujet"]').selectOption('ame');
  await expect(shown).toHaveCount(2);
  await expect(page.locator('.cq-overview a:visible')).toHaveCount(2);
  await page.locator('select[name="effet"]').selectOption('extension');
  await expect(shown).toHaveCount(1);
  await expect(page).toHaveURL(/#org=singa&sujet=ame&effet=extension$/);
  await page.reload();
  await expect(shown).toHaveCount(1);
  await expect(shown).toHaveAttribute('id', 'singa-ame-melenchon');
  const job = page.waitForEvent('download');
  await page.locator('.cq-export').press('Enter');
  const notes = await readFile(await (await job).path(), 'utf8');
  expect(notes).toContain(
    'https://polradar.fr/consultations/#singa-ame-melenchon',
  );
  expect(notes).toContain('F3079');
  expect(notes).toContain('questionnaire-singa/');
  expect(notes).toContain('sans justificatif de domicile');
  expect(notes).not.toContain('Glucksmann');
  await page.locator('select[name="candidat"]').selectOption('philippe');
  await expect(page.locator('.cq-empty')).toBeVisible();
  await expect(page.locator('.cq-export')).toBeDisabled();
  await page.locator('.cq-tools button[type=reset]').press('Enter');
  await expect(shown).toHaveCount(24);
  await expect(page.locator('.cq-empty')).toBeHidden();
  await page.locator('.cq-overview a[href="#otre-cumul-lepen"]').press('Enter');
  await expect(page.locator('#otre-cumul-lepen')).toBeFocused();
  await expect(page.locator('#otre-cumul-lepen .cq-follow p')).toBeVisible();
  const context = page.locator('#otre-cumul-lepen .cq-context');
  await expect(context).toBeVisible();
  await expect(context).toHaveAttribute('href', '#sujet-cumul');
  await page.goBack();
  await expect(shown).toHaveCount(24);
});

test('chaque lecture FR et EN renvoie à la même pièce et à la même version du JSON', async ({
  page,
  request,
}) => {
  const data = await (await request.get('/api/consultations.json')).json();
  const build = await (await request.get('/build.json')).json();
  expect(data.sourceCommit).toBe(build.sourceCommit);
  const broken: string[] = [];
  page.on('response', (resp) => {
    if (resp.status() >= 400) broken.push(resp.url());
  });
  for (const lang of ['fr', 'en']) {
    await page.goto(
      (lang === 'en' ? '/en' : '') + '/consultations/#singa-ame-melenchon',
    );
    await expect(page.locator('#singa-ame-melenchon')).toBeFocused();
    for (const item of data.items) {
      const row = page.locator('#' + item.id);
      await expect(row.locator('.cq-statement')).toContainText(
        item.position[lang],
      );
      await expect(row.locator('.cq-impact')).toHaveText(item.impact[lang]);
      await expect(row.locator('.cq-links a').first()).toHaveAttribute(
        'href',
        item.source.url,
      );
      await expect(row).toHaveAttribute('data-digest', item.evidenceSha256);
    }
    for (const width of [320, 375, 720, 980, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
    }
  }
  expect(broken).toEqual([]);
});

test('les catalogues français et anglais renvoient à la fiche dans la langue choisie', async ({
  page,
}) => {
  const filter = '#candidate=philippe&type=consultation';
  for (const [path, destination] of [
    ['/recherche/', '/consultations/'],
    ['/en/search/', '/en/consultations/'],
  ]) {
    await page.goto(path + filter);
    const response = page.locator(
      'a[href="' + destination + '#otre-recharge-philippe"]',
    );
    await expect(response.first()).toBeVisible({ timeout: 15000 });
    await response.first().press('Enter');
    await expect(page.locator('#otre-recharge-philippe')).toBeFocused();
  }
});

test('le raccourci des questionnaires laisse le titre des mesures au-dessus de la barre mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/candidats/attal/');
  await page.evaluate(() => document.fonts.ready);
  const title = await page.locator('#mesures-du-candidat').boundingBox();
  const bar = await page
    .locator('.publication-header .site-navigation')
    .boundingBox();
  expect(title!.y + title!.height).toBeLessThanOrEqual(bar!.y);
  await page.locator('.profile-sections summary').press('Enter');
  const link = page.getByRole('link', {
    name: 'Questionnaires des organisations et réponses',
  });
  await expect(link).toHaveAttribute('href', '/consultations/#candidat=attal');
  expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test('les paramètres inconnus sont ignorés et le dossier mène aux seules réponses du candidat', async ({
  page,
}) => {
  await page.goto('/consultations/#org=%3Cimg%20src%3Dx%3E&effet=constructor');
  await expect(page.locator('.cq-tools output')).toHaveText(
    '24 sur 24 positions',
  );
  await page.goto('/candidats/glucksmann/');
  await page
    .locator('.profile-jumps a[href*="/consultations/"]')
    .press('Enter');
  await expect(
    page.locator('article[data-person="glucksmann"]:visible'),
  ).toHaveCount(5);
  await expect(page.locator('.cq-group article:visible')).toHaveCount(5);
});
