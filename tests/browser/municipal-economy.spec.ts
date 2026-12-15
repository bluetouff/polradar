import { test, expect } from '@playwright/test';

test('le changement de commune actualise les chiffres, les repères et le fichier du département', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('/data/territoires/'))
      requests.push(new URL(req.url()).pathname);
  });
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/territoires/#commune=35238');
  const select = async (code: string) => {
    const input = page.locator('#territory-query');
    await input.fill(code);
    await input.press('Enter');
    await expect(page.locator('[data-place]')).toContainText(code);
    expect(
      await page.locator('html').evaluate((node) => node.scrollWidth),
    ).toBeLessThanOrEqual(320);
  };
  const metric = (key: string, level = 'commune') =>
    page
      .locator(
        '[data-economic-field=' + key + '] [data-level=' + level + '] dd',
      )
      .first();
  await expect(metric('median')).toHaveText('25 100 €');
  await expect(metric('poverty')).toHaveText('22,7 %');
  await expect(metric('unemployment')).toHaveText('13,8 %');
  await expect(metric('unemployment', 'department')).toHaveText('8,8 %');
  await expect(metric('price')).toHaveText('3 841 €/m²');
  await expect(page.locator('[data-sales]')).toHaveText('17 170 ventes');
  await expect(page.locator('[data-account=debt]')).toHaveText('1 297,77 €');
  await select('01001');
  await expect(metric('poverty')).toHaveText('Non diffusé');
  await expect(metric('poverty', 'department')).toContainText('%');
  await expect(
    page.locator('[data-economic-field=poverty] .track:visible'),
  ).toHaveCount(0);
  await select('01019');
  await expect(metric('median')).toHaveText('Non diffusé');
  await expect(metric('price')).toHaveText('Indisponible');
  await expect(page.locator('[data-sales]')).toContainText('2 ventes');
  await expect(page.locator('[data-economy-source]')).toHaveAttribute(
    'href',
    '/data/territoires/01.json',
  );
  expect(requests).toEqual([
    '/data/territoires/35.json',
    '/data/territoires/01.json',
  ]);
  await select('97611');
  await expect(metric('median')).toHaveText('Indisponible');
  await expect(page.locator('[data-account=debt]')).toHaveText('717,57 €');
  await select('2A001');
  await expect(page.locator('[data-account=debt]')).toHaveText('0 €');
  await select('75056');
  await expect(metric('median')).toHaveText('33 650 €');
  await select('75101');
  await expect(page.locator('[data-economy]')).toBeHidden();
  await expect(page.locator('[data-economy-unavailable]')).toBeVisible();
});
test('une panne sur le fichier de la commune ne laisse pas de chiffres de Paris et autorise une nouvelle recherche', async ({
  page,
}) => {
  await page.route('**/data/territoires/35.json', (route) => route.abort(), {
    times: 1,
  });
  await page.goto('/en/local-indicators/#commune=35238');
  await expect(page.locator('[data-place]')).toContainText('Rennes');
  await expect(page.locator('[data-context-error]')).toBeVisible();
  await expect(page.locator('[data-economy]')).toBeHidden();
  await expect(page.locator('[data-context-field=population] dd')).toHaveText(
    '230,890',
  );
  await page.locator('#territory-query').fill('35238');
  await page.locator('#territory-query').press('Enter');
  await expect(page.locator('[data-account=expenses]')).toHaveText('€1,480.62');
  await expect(page.locator('[data-context-error]')).toBeHidden();
});
test('les cinq thèmes et les sources sont présents sur la fiche statique sans JavaScript', async ({
  browser,
}) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 800 },
  });
  try {
    await page.goto('/territoires/');
    await expect(page.locator('[data-economic-field]')).toHaveCount(4);
    await expect(page.locator('[data-account]')).toHaveCount(3);
    const summary = page.locator('[data-economy] summary');
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-economy] details a')).toHaveCount(5);
    await expect(page.locator('[data-economy-source]')).toBeVisible();
  } finally {
    await page.close();
  }
});

for (const path of ['/territoires/', '/en/local-indicators/']) {
  test(`les indicateurs et les sources restent lisibles à 200 % sur mobile (${path})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 780 });
    await page.goto(path);
    await page.evaluate(async () => {
      document.documentElement.style.setProperty(
        'font-size',
        '200%',
        'important',
      );
      await document.fonts.ready;
    });
    const checkWidth = async () => {
      expect(
        await page.locator('html').evaluate((node) => node.scrollWidth),
      ).toBeLessThanOrEqual(320);
    };
    await checkWidth();
    await page.locator('[data-economy] summary').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-economy-source]')).toBeVisible();
    await checkWidth();
  });
}

for (const en of [false, true]) {
  test(`recherche locale par nom et distinction des homonymes (${en ? 'en' : 'fr'})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 810 });
    await page.goto(en ? '/en/search/' : '/recherche/');
    if (en)
      await page
        .locator('[data-en-search] select[name=mode]')
        .selectOption('recherche');
    const field = page.locator(en ? '#en-question' : '#search-query');
    const results = page.locator(en ? '[data-en-answer]' : '#search-results');
    const prefix = en ? '/en/local-indicators/' : '/territoires/';
    const submit = async (q: string) => {
      await field.fill(q);
      await field.press('Enter');
    };
    await submit(en ? 'Poverty rate in Saint-Denis' : 'Pauvreté à Saint-Denis');
    await expect(results.locator('a[href*="#commune="]')).toHaveCount(4);
    await submit(
      en
        ? 'Census unemployment rate in Le Tampon'
        : 'Part de la population active au chômage au Tampon',
    );
    await expect(
      results.locator('a[href="' + prefix + '#commune=97422"]'),
    ).toBeVisible();
    await submit(
      en ? 'Unemployment in Saint-Denis 93066' : 'Chômage à Saint-Denis (93)',
    );
    await expect(
      results.locator('a[href="' + prefix + '#commune=93066"]'),
    ).toBeVisible();
    await expect(results.locator('a[href*="#commune="]')).toHaveCount(1);
    await submit(en ? 'Poverty rate in Toulosue' : 'Pauvreté à Toulosue');
    await expect(
      results.locator('a[href="' + prefix + '#commune=31555"]'),
    ).toBeVisible();
    await submit(en ? 'Median income in Rennes' : 'Revenu médian à Rennes');
    const link = results.locator('a[href="' + prefix + '#commune=35238"]');
    await expect(link).toBeVisible();
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-place]')).toContainText('Rennes');
    await expect(
      page
        .locator('[data-economic-field=median] [data-level=commune] dd')
        .first(),
    ).toHaveText(en ? '€25,100' : '25 100 €');
  });
}
