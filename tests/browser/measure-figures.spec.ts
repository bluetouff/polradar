import { expect, test } from '@playwright/test';

const slug = 'polony-orienter-epargne-fonds-souverain';
const cases = [
  {
    path: '/mesures/' + slug + '/',
    title: 'Chiffres clés',
    values: ['27 milliards d’euros par an', '40 milliards d’euros par an'],
  },
  {
    path: '/en/records/' + slug + '/',
    title: 'Key figures',
    values: ['27 billion euros per year', '40 billion euros per year'],
  },
];

test('les montants exacts et leurs sources restent lisibles sur chaque fiche FR/EN', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const { path, title, values } of cases) {
        await page.goto(path);
        const section = page.getByRole('region', { name: title, exact: true });
        await expect(section.locator('data')).toHaveCount(4);
        const rows = section.locator('.measure-figure');
        await expect(rows.nth(2).locator('strong')).toHaveText(values[0]);
        await expect(rows.nth(3).locator('strong')).toHaveText(values[1]);
        await expect(rows.nth(2).locator('data')).toHaveAttribute(
          'value',
          '27000000000',
        );
        await expect(rows.nth(3).locator('data')).toHaveAttribute(
          'value',
          '40000000000',
        );
        await expect(rows.nth(2).getByRole('link')).toHaveAttribute(
          'href',
          'https://www.npolony.fr/projet/mesures/programme-mesures.pdf#page=5',
        );
        await expect(rows.nth(3).getByRole('link')).toHaveAttribute(
          'href',
          'https://www.npolony.fr/discours/premier-meeting/un-new-deal-productif',
        );
        await rows.nth(3).getByRole('link').focus();
        await expect(rows.nth(3).getByRole('link')).toBeFocused();
        expect(
          await section
            .locator('data, .measure-figure-proof')
            .evaluateAll((elements) =>
              elements.every((element) => {
                const range = document.createRange();
                range.selectNodeContents(element);
                const card = element
                  .closest('.measure-figure')!
                  .getBoundingClientRect();
                return (
                  new Set(
                    [...range.getClientRects()]
                      .filter((rect) => rect.width > 0)
                      .map((rect) => Math.round(rect.top)),
                  ).size <= (element.nodeName === 'DATA' ? 1 : 2) &&
                  element.getBoundingClientRect().right <= card.right
                );
              }),
            ),
          path + ' · ' + width,
        ).toBe(true);
        expect(
          await page.locator('html').evaluate((node) => node.scrollWidth),
        ).toBe(width);
        if (width === 1440) {
          expect(
            await rows.evaluateAll((cards) =>
              [0, 2].every((index) => {
                const left = cards[index]
                  .querySelector('data')!
                  .getBoundingClientRect();
                const right = cards[index + 1]
                  .querySelector('data')!
                  .getBoundingClientRect();
                return left.x < right.x && Math.abs(left.y - right.y) < 1;
              }),
            ),
          ).toBe(true);
        }
      }
    }
  } finally {
    await page.close();
  }
});
