import { test, expect } from '@playwright/test';

const path = '/radar/comprendre/';
const data = '/api/radar/comprendre.json';

test('Premier tour, accès direct aux preuves et distinction des éditions', async ({
  page,
  request,
}) => {
  const doc = await (await request.get(data)).json();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(path);
  await expect(page.locator('#rd-live')).toBeVisible();
  await page.locator('#rd-person').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#rd-family')).toBeFocused();
  for (const vue of ['comparaisons', 'mouvements', 'configurations']) {
    const item = doc[vue][0];
    if (!item) {
      await page.goto(path + '#vue=' + vue);
      await expect(page.locator('#rd-results')).toContainText('Aucun résultat');
      continue;
    }
    await page.goto(item.url + '&edition=' + doc.sourceCommit);
    const lines = page.locator('.rd-opening');
    await expect(lines).toHaveCount(1);
    await expect(lines.locator('summary').first()).toBeVisible();
    await expect(lines.locator('.rd-reason')).toHaveText(
      item.raisons.join(' '),
    );
    await lines.locator('.rp-dossier summary').press('Enter');
    await expect(lines.locator('.rp-dossier textarea')).toHaveValue(
      new RegExp(item.id),
    );
    await lines.getByRole('button', { name: 'Copier la requête MCP' }).click();
    const request = JSON.parse(
      await lines.locator('.rp-dossier textarea').inputValue(),
    );
    expect(request.arguments).toMatchObject({
      mode: 'comprendre',
      format: 'dossier',
      vue,
      ref: item.id,
      expectedRevision: doc.sourceCommit,
    });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBe(0);
  }
  const other = (doc.sourceCommit[0] === 'a' ? 'b' : 'a').repeat(40);
  await page.goto(path + '#vue=comparaisons&edition=' + other);
  await expect(page.locator('#rd-message')).toContainText('autre édition');
  await expect(page.locator('#rd-live')).toBeHidden();
  await page.goto(path + '#vue=configurations&candidat=inconnu');
  await expect(page.locator('#rd-message')).toContainText('aucune lecture');
});

test('Premier tour, la carte distingue présence, absence et absence de test', async ({
  page,
  request,
}) => {
  const doc = await (await request.get(data)).json();
  await page.goto(path + '#vue=configurations');
  await expect(page.locator('#rd-live')).toBeVisible();
  const candidat = await page.locator('#rd-person').inputValue();
  const pivot = page.locator('#rd-pivot');
  if ((await pivot.locator('option').count()) <= 1) {
    await expect(page.locator('.rd-test')).toHaveCount(1);
    return;
  }
  await pivot.selectOption({ index: 1 });
  const other = await pivot.inputValue();
  const rows = doc.configurations.filter(
    (r: { candidat: string }) => r.candidat === candidat,
  );
  const cells = page.locator('#rd-context .rd-test');
  await expect(cells.first()).toContainText('Avec ');
  await expect(cells.nth(1)).toContainText('Sans ');
  const total = rows.flatMap((r: { preuves: string[] }) => r.preuves).length;
  await expect(cells.locator('.rd-strip span')).toHaveCount(total);
  const withOther = rows.filter((r: { avec: string[] }) =>
    r.avec.includes(other),
  );
  await expect(cells.first().locator('.rd-strip span')).toHaveCount(
    withOther.flatMap((r: { preuves: string[] }) => r.preuves).length,
  );
  await page.locator('#rd-context details summary').press('Enter');
  await expect(page.locator('.rd-bucket').first()).toBeVisible();
});
test('Premier tour sans JavaScript, aperçu daté et méthode accessibles', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 820 },
  });
  try {
    await page.goto(path + '#comparaisons');
    await expect(page.locator('#rd-fallback')).toContainText(
      'Aperçu de l’édition',
    );
    await expect(page.locator('#comparaisons')).toBeVisible();
    await page.locator('.rd footer summary').press('Enter');
    await expect(
      page.locator('.rd footer a[href="' + data + '"]'),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      ),
    ).toBe(0);
  } finally {
    await page.close();
  }
});
