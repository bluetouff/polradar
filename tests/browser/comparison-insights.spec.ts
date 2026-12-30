import { expect, test } from '@playwright/test';

const deficit = 'philippe-fiscalite-1';
const spending = 'zemmour-septembre-depenses-publiques-50-pourcent-pib';
const levies = 'herlin-prelevements-obligatoires';

for (const en of [false, true]) {
  const root = en ? '/en/compare/' : '/comparer/';
  const theme = en ? 'budget' : 'fiscalite';
  const record = (id: string) =>
    en
      ? '/en/records/' + id + '/#economic-context'
      : '/mesures/' + id + '/#repere-economique';
  const compare = root + '#comparaison?';
  const policy = en ? '.en-policy' : '.measure-content';

  test.describe(root + ' · Cartes Économie', () => {
    test('deux propositions de déficit gardent leur propre lien vers le graphique', async ({
      page,
    }) => {
      await page.goto(compare + 'theme=' + theme + '&c=philippe%2Cvillepin');
      const cards = page.locator('[data-economy="perspectives"]');
      await expect(cards).toHaveCount(2);
      for (const [index, id] of [
        deficit,
        'villepin-objectif-deficit',
      ].entries()) {
        const card = cards.nth(index);
        await expect(card).toHaveAttribute('href', record(id));
        await expect(card.locator('.figure b')).toHaveText(
          en ? ['5.1%', '115.7%'] : ['5,1 %', '115,7 %'],
        );
        await expect(card.locator('svg[role="img"]')).toHaveCount(2);
        await expect(card.locator('.source')).toContainText('Insee');
        await expect(
          page
            .locator(policy)
            .filter({ has: page.locator('a[href="' + record(id) + '"]') }),
        ).toHaveCount(1);
      }
      await cards.first().press('Enter');
      await expect(page).toHaveURL(
        (url) => url.pathname + url.hash === record(deficit),
      );
      await expect(page.locator('.economy-context')).toBeFocused();
      await expect(page.locator('[data-insight="blue"]')).toBeVisible();
    });

    test('la question sur les dépenses n’affiche le cadran que sous la mesure chiffrée', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 820 });
      await page.goto(
        compare + 'question=fiscalite-depenses-publiques&c=zemmour%2Cattal',
      );
      const card = page.locator('.comparison-insight');
      await expect(card).toHaveCount(1);
      await expect(card).toHaveAttribute('href', record(spending));
      await expect(card.locator('.figure b')).toHaveText(
        en ? ['€91.16', '€8.84'] : ['91,16 €', '8,84 €'],
      );
      await expect(card.locator('circle').last()).toHaveAttribute(
        'stroke-dasharray',
        '8.84 100',
      );
      await expect(page.locator(policy).filter({ has: card })).toContainText(
        /50\s*%/,
      );
      expect(
        await card.evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
      const tabs = page.getByRole('tab');
      await tabs.last().click();
      await expect(card).toBeHidden();
      await tabs.first().click();
      await expect(card).toBeVisible();
    });

    test('la frise reprend les deux dates et ne se répète pas sur les autres mesures fiscales', async ({
      page,
    }) => {
      await page.goto(
        compare + 'theme=' + theme + '&c=herlin%2Cphilippe&archives=1',
      );
      await expect(
        page.locator('a[href="' + record(deficit) + '"]'),
      ).toBeVisible();
      if (en) {
        await expect(page.locator('[data-economy="speech"]')).toHaveCount(0);
        await page.locator('[data-compare-more] a').first().click();
      }
      const card = page.locator('[data-economy="speech"]');
      await expect(card).toHaveCount(1);
      await expect(card).toHaveAttribute('href', record(levies));
      await expect(card.locator('.figure b')).toHaveText(
        en ? ['43.6%', '48%'] : ['43,6 %', '48 %'],
      );
      await expect(card.locator('time').first()).toHaveAttribute(
        'datetime',
        '2026-05-29',
      );
      await expect(card.locator('time').last()).toHaveAttribute(
        'datetime',
        '2026-06-28',
      );
      await expect(page.locator(policy).filter({ has: card })).toContainText(
        /35\s*%/,
      );
      await expect(
        page.locator('[data-scope="archive"] .comparison-insight'),
      ).toHaveCount(0);
      await expect(
        page.locator(
          en
            ? '.en-policy > p + .comparison-insight[data-economy="speech"] + details'
            : '.measure-quantities + .comparison-insight[data-economy="speech"] + .measure-links',
        ),
      ).toHaveCount(1);
    });
  });
}

test('une version antérieure ou une clé inconnue ne reprend pas la carte actuelle', async ({
  page,
}) => {
  await page.route('**/en/compare/budget.json', async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    json.philippe.excerpts[0].versionId = deficit + '-v4';
    json.villepin.excerpts[0].versionId = 'unreviewed-v1';
    await route.fulfill({ response, json });
  });
  await page.goto(
    '/en/compare/#comparaison?theme=budget&c=philippe%2Cvillepin',
  );
  await expect(page.locator('[data-compare-status]')).toContainText('Showing');
  await expect(page.locator('.en-policy h3').first()).toContainText('2.5%');
  await expect(page.locator('.comparison-insight')).toHaveCount(0);
});
