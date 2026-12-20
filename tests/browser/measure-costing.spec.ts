import { expect, test } from '@playwright/test';

const slug = 'polony-orienter-epargne-fonds-souverain';
const book =
  'https://www.npolony.fr/projet/mesures/programme-mesures.pdf#page=5';
const speech =
  'https://www.npolony.fr/discours/premier-meeting/un-new-deal-productif';
const replay = 'https://www.youtube.com/watch?v=Th1qBzG5r9s&t=3921s';

const editions = [
  {
    records: '/mesures/',
    registry: '/budget-programmes/',
    title: 'Chiffrage documenté',
    amount: '27 Md€',
    annual: 'Montant annuel',
    alternate: '40 milliards d’euros par an sur dix ans',
    assumption: 'Le scénario du meeting ne s’y ajoute pas.',
    version: '#version-4',
    range: '8 à 12 Md€',
    gross: 'Brut',
  },
  {
    records: '/en/records/',
    registry: '/en/programme-budgets/',
    title: 'Documented estimates',
    amount: '€27bn',
    annual: 'Annual amount',
    alternate: '€40 billion a year for ten years',
    assumption: 'The rally scenario is an alternative for the same fund.',
    version: '#' + slug + '-v4',
    range: '€8bn to €12bn',
    gross: 'Gross',
  },
];

test('les montants, hypothèses et sources originales ont la même présentation FR/EN', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
  try {
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const edition of editions) {
        await page.goto(edition.records + slug + '/');
        const section = page.getByRole('region', {
          name: edition.title,
          exact: true,
        });
        await expect(section.locator('data')).toHaveText(edition.amount);
        await expect(section.locator('data')).toHaveAttribute(
          'value',
          '27000000000',
        );
        await expect(section.locator('.costing-period')).toHaveText(
          edition.annual,
        );
        await expect(section.locator('.costing-horizon')).toContainText(
          edition.alternate,
        );
        await expect(section.locator('.costing-assumptions')).toContainText(
          edition.assumption,
        );
        await expect(section.locator('.costing-versions a')).toHaveAttribute(
          'href',
          edition.records.startsWith('/en/')
            ? edition.version
            : edition.records + slug + '/' + edition.version,
        );
        await expect(page.locator(edition.version)).toHaveCount(1);
        const originals = section.locator('.costing-sources a');
        expect(
          await originals.evaluateAll((links) =>
            links.map((l) => l.getAttribute('href')),
          ),
        ).toEqual([book, speech, replay]);
        await originals.first().focus();
        await expect(originals.first()).toBeFocused();
        const layout = await section.evaluate((node) => {
          const overview = node
            .querySelector('.costing-overview')!
            .getBoundingClientRect();
          const evidence = node
            .querySelector('.costing-evidence')!
            .getBoundingClientRect();
          const amount = node.querySelector('data')!.getBoundingClientRect();
          return {
            fits:
              amount.right <= overview.right &&
              evidence.right <= node.getBoundingClientRect().right,
            sideBySide:
              evidence.left >= overview.right && evidence.top === overview.top,
            wide: node.clientWidth >= 624,
          };
        });
        expect(layout.fits).toBe(true);
        expect(layout.sideBySide).toBe(layout.wide);
        expect(
          await page.locator('html').evaluate((node) => node.scrollWidth),
        ).toBe(width);
        if (width === 320) {
          await section.locator('.costing-register').press('Enter');
          await expect(page).toHaveURL(
            edition.registry + '#polony-fonds-investissements',
          );
          await expect(
            page.locator('#polony-fonds-investissements'),
          ).toBeVisible();
        }
      }
    }

    await page.setViewportSize({ width: 320, height: 900 });
    for (const edition of editions) {
      await page.goto(
        edition.records + 'ruffin-logement-construction-publique/',
      );
      const range = page.locator(
        '[data-costing-id="ruffin-logements-jeunes"] data',
      );
      await expect(range).toHaveText(edition.range);
      await expect(range).toHaveAttribute('value', '8000000000');
      await expect(range).toHaveAttribute('data-upper-euros', '12000000000');
      await page.goto(edition.records + 'lepen-retraites-chiffrage-2032/');
      const pensions = page.locator(
        '[data-costing-id="lepen-retraites-cout-brut"]',
      );
      await expect(pensions.locator('.costing-period')).toContainText([
        edition.gross,
      ]);
      await expect(
        pensions.locator('.costing-sources a').first(),
      ).toHaveAttribute(
        'href',
        'https://www.youtube.com/watch?v=zKjV6bmKSF8&t=1894s',
      );
    }
  } finally {
    await page.close();
  }
});
