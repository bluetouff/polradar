import { test, expect } from '@playwright/test';
import sharp from 'sharp';

test('le comparateur retrouve la règle de branche et sa source à partir du lien partagé', async ({
  page,
}) => {
  await page.goto(
    '/comparer/#comparaison?c=agnelli%2Ckazib&question=travail-duree-travail',
  );
  const cards = page.locator('.comparison-card');
  await expect(cards).toHaveCount(2);
  const candidate = cards.filter({ hasText: 'Philippe Agnelli' });
  await expect(candidate).toContainText('35 heures');
  await expect(candidate).toContainText('Sans accord de branche');
  const citations = candidate.locator('.q-citations').first();
  await citations.locator('summary').press('Enter');
  for (const number of [1, 70]) {
    await expect(
      citations.locator(
        'a[href="https://www.parti-reussirensemble.fr/programme/travail-salaires/#travail-salaires-' +
          number +
          '"]',
      ),
    ).toBeVisible();
  }
  await expect(cards.filter({ hasText: 'Kazib' })).toContainText('28 heures');
  await page.reload();
  await expect(candidate).toContainText('35 heures');
});

test('les versions française et anglaise de la pension minimale citent la même proposition et le même tableau', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
  });
  try {
    const page = await context.newPage();
    for (const base of ['/mesures/', '/en/records/']) {
      const result = await page.goto(base + 'agnelli-pr-0f6b04/');
      expect(result?.status()).toBe(200);
      await expect(page.locator('main')).toContainText('Philippe Agnelli');
      await expect(
        page
          .locator(
            'a[href="https://www.parti-reussirensemble.fr/programme/retraites/#retraites-24"]',
          )
          .first(),
      ).toBeAttached();
      await expect(
        page.locator('a[href$="C-RE-9d4a1.pdf#page=6"]').first(),
      ).toBeAttached();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(361);
    }
  } finally {
    await context.close();
  }
});

test('le portrait d’Agnelli remplit le cadre sans coins blancs dans les deux langues', async ({
  page,
}) => {
  for (const [width, base] of [
    [360, '/candidats/'],
    [1440, '/en/candidates/'],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const route of [base, base + 'agnelli/']) {
      await page.goto(route);
      const frame = page
        .locator('.person-visual, .profile-portrait')
        .filter({ has: page.locator('.portrait-agnelli') })
        .first();
      await expect(frame).toBeVisible();
      await expect(frame).toHaveCSS('border-radius', '0px');
      await frame
        .locator('img')
        .evaluate((img: HTMLImageElement) => img.decode());
      const { data, info } = await sharp(await frame.screenshot())
        .removeAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      for (const x of [3, info.width - 4]) {
        for (const y of [3, info.height - 4]) {
          const pixel = (y * info.width + x) * info.channels;
          expect(Math.min(...data.subarray(pixel, pixel + 3))).toBeLessThan(
            242,
          );
        }
      }
    }
  }
});
