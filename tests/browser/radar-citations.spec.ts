import { test, expect } from '@playwright/test';
const index = '/radar/citations/';
const duel = index + 'cite-duel-20261215/';
test('Sans script, chaque citation garde sa conclusion, ses dates au clavier et ses sources', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
    viewport: { width: 320, height: 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto(index);
    const links = await page
      .locator('.rc-entry h2 a')
      .evaluateAll((nodes) => nodes.map((a) => a.getAttribute('href')!));
    expect(links).toContain(duel);
    for (const href of links) {
      await page.goto(href);
      const selected = page.locator('.rc-time input:checked');
      await selected.focus();
      const active = page.locator('.rc-day:visible');
      await expect(active).toHaveCount(1);
      await page.keyboard.press('ArrowRight');
      await expect(page.locator('#jour-0')).toBeChecked();
      await expect(active).toHaveId('lecture-0');
      await page.keyboard.press('ArrowRight');
      await expect(active).toHaveId('lecture-1');
      await expect(page.locator('#citation-texte')).toHaveValue(
        new RegExp(href),
      );
      if (href === duel) {
        await expect(active).toContainText('35 des 36 listes');
        await expect(active.locator('.rc-line i')).toHaveCount(36);
        await expect(active.locator('.rc-line i[data-etat=non]')).toHaveCount(
          1,
        );
        await active.locator('summary').first().press('Enter');
        await expect(
          active.locator('.rc-source:visible a').first(),
        ).toHaveAttribute(
          'href',
          /^https:.*122961-resultats-ensemble\.pdf#page=16$/,
        );
        await page.locator('#jour-4').press('Space');
        await expect(
          active.locator('.rc-line i[data-etat=egalite]'),
        ).toHaveCount(2);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
    }
  } finally {
    await context.close();
  }
});
test('La citation copiée reste datée même après une autre lecture', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-write', 'clipboard-read']);
  await page.goto(duel);
  await page.locator('label[for=jour-0]').click();
  await page.getByRole('button', { name: 'Copier la citation' }).click();
  await expect(page.locator('#etat-copie')).toHaveText('Citation copiée.');
  const value = await page.evaluate(() => navigator.clipboard.readText());
  expect(value).toContain('38 des 44 listes');
  expect(value).toContain('15 décembre 2026');
  expect(value).toContain(duel);
});
test('Relire deux dates sans transmettre les saisies et retrouver une édition conservée', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  const requests: string[] = [];
  await page.goto('/radar/verifier/');
  const summary = page.locator('.rv-time > summary');
  await expect(summary).toBeVisible();
  await summary.press('Enter');
  page.on('request', (req) => requests.push(req.url()));
  const form = page.locator('.rv-time form');
  const end = await form.locator('input').last().getAttribute('max');
  const start = new Date(end + 'T12:00Z');
  start.setUTCDate(start.getUTCDate() - 15);
  await form.locator('input').first().fill(start.toISOString().slice(0, 10));
  await form.locator('button').press('Enter');
  await expect(page.locator('.rv-period-result')).toHaveCount(2);
  if (end === '2026-12-15')
    await expect(page.locator('.rv-time')).toContainText(
      'Premier changement le 1 déc. 2026',
    );
  await form.locator('input').first().fill(end!);
  await form.locator('button').press('Enter');
  await expect(page.locator('.rv-time')).toContainText('antérieure');
  expect(
    requests.some((r) => r.includes(start.toISOString().slice(0, 10))),
  ).toBe(false);
  await page.goto(
    '/radar/verifier/#candidat=melenchon&adversaire=lisnard&frequence=toujours&jours=30&edition=ec3e72d16825a7a4b9e8912adeeb2819d4d588b3',
  );
  await expect(page.locator('#rv-resultat a[href="' + duel + '"]')).toHaveCount(
    1,
  );
});
