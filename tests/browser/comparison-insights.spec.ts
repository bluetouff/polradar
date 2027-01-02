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
  const filterName = en ? 'With charts' : 'Avec graphique';

  test.describe(root + ' · Cartes Économie', () => {
    test('le filtre compte aussi les graphiques au-delà des premiers extraits et restaure les fiches', async ({
      page,
    }) => {
      await page.goto(
        compare + 'theme=' + theme + '&c=herlin%2Cphilippe&archives=1',
      );
      const filter = page.getByRole('checkbox', { name: filterName + ' 2' });
      const rows = page.locator('#comparison-cards ' + policy + ':visible');
      const more = page.locator('[data-compare-more] a').first();
      const body = page.locator('.comparison-body').first();
      await expect(filter).toBeVisible();
      await expect(filter).toHaveAttribute('aria-controls', 'comparison-cards');
      if (en) {
        await expect(more).toBeVisible();
        await expect(page.locator('[data-economy="speech"]')).toHaveCount(0);
      } else {
        await body.locator('summary').first().click();
        await expect(body).toHaveJSProperty('open', false);
      }
      const original = await rows.count();
      await filter.press('Space');
      await expect(filter).toBeFocused();
      await expect(filter).toBeChecked();
      await expect(rows).toHaveCount(2);
      await expect(rows.first().locator('.comparison-insight')).toHaveAttribute(
        'href',
        record(levies),
      );
      await expect(rows.last().locator('.comparison-insight')).toHaveAttribute(
        'href',
        record(deficit),
      );
      await expect(
        page.locator(
          '[data-compare-more]:visible, [data-scope="archive"]:visible',
        ),
      ).toHaveCount(0);
      await filter.uncheck();
      await expect(rows).toHaveCount(original);
      if (en) {
        await more.click();
        await expect(page.locator('[data-economy="speech"]')).toBeVisible();
        const expanded = await rows.count();
        await filter.check();
        await expect(rows).toHaveCount(2);
        await filter.uncheck();
        await expect(rows).toHaveCount(expanded);
      } else {
        await expect(body).toHaveJSProperty('open', false);
      }
    });

    test('le compteur suit la sélection et disparaît quand la question ne contient aucun graphique', async ({
      page,
    }) => {
      await page.goto(
        compare + 'theme=' + theme + '&c=zemmour%2Cherlin%2Cphilippe',
      );
      const filter = page.locator('#comparison-chart-filter input');
      await expect(filter).toHaveAccessibleName(filterName + ' 4');
      await filter.check();
      await expect(page.locator('.comparison-insight:visible')).toHaveCount(4);
      await page.goto(
        compare + 'question=climat-production-nucleaire&c=melenchon%2Clisnard',
      );
      await expect(
        page.locator('#comparison-cards ' + policy).first(),
      ).toBeVisible();
      await expect(page.locator('#comparison-chart-filter')).toBeHidden();
      await expect(page.locator('.comparison-insight')).toHaveCount(0);
      await page.goBack();
      await expect(filter).toBeVisible();
      await expect(filter).not.toBeChecked();
    });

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
      const filter = page.getByRole('checkbox', { name: filterName + ' 1' });
      await filter.press('Space');
      await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
      await expect(card).toBeVisible();
      await expect(tabs.last()).toContainText('· 0');
      await tabs.first().press('ArrowRight');
      await expect(page.getByRole('tabpanel')).toContainText(
        en ? 'No policies with charts' : 'Aucune mesure avec graphique',
      );
      await expect(
        page.locator('#comparison-cards ' + policy + ':visible'),
      ).toHaveCount(0);
      await tabs.last().press('ArrowLeft');
      await filter.press('Space');
      await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
      await expect(tabs.last()).not.toContainText('· 0');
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

test('un chargement anglais en cours ne réintroduit pas de fiches sous le filtre', async ({
  page,
}) => {
  const pending = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  await page.route('**/en/compare/budget/herlin.json', async (route) => {
    started.resolve();
    await pending.promise;
    await route.continue();
  });
  await page.goto('/en/compare/#comparaison?theme=budget&c=herlin%2Cphilippe');
  const filter = page.getByRole('checkbox', { name: 'With charts 2' });
  const panel = page.locator('[data-compare-panel]').first();
  const more = panel.locator('[data-compare-more] a');
  await expect(filter).toBeVisible();
  await more.click();
  await started.promise;
  await filter.check();
  pending.resolve();
  await expect(panel.locator('[role=status]')).toHaveText('');
  await expect(panel.locator('.en-policy')).toHaveCount(1);
  await expect(filter).toBeFocused();
  await filter.uncheck();
  await expect(panel.locator('.en-policy')).toHaveCount(2);
  await more.click();
  await expect(panel.locator('[data-economy="speech"]')).toBeVisible();
});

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
  await expect(page.locator('#comparison-chart-filter')).toBeHidden();
});
