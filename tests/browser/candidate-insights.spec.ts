import { expect, test } from '@playwright/test';

for (const en of [false, true]) {
  const root = en ? '/en/candidates/' : '/candidats/';
  const list = en ? '#policy-topic-list' : '#resultats';
  const policy = en ? '.en-policy' : '.measure-row';
  const name = en ? 'With charts' : 'Avec graphique';
  const record = (id: string) =>
    en
      ? '/en/records/' + id + '/#economic-context'
      : '/mesures/' + id + '/#repere-economique';

  test.describe(root + ' · Mesures avec graphique', () => {
    test('le filtre compte deux mesures distinctes et préserve les archives', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 320, height: 820 });
      await page.goto(root + 'zemmour/');
      const filter = page.getByRole('checkbox', {
        name: name + ' 2',
        exact: true,
      });
      await expect(filter).toBeVisible();
      await expect(filter).toHaveAttribute('aria-controls', list.slice(1));
      await filter.press('Space');
      await expect(filter).toBeChecked();
      await expect(filter).toBeFocused();
      const rows = page.locator(list + ' ' + policy + ':visible');
      await expect(rows).toHaveCount(2);
      await expect(
        page
          .locator('#theme-fiscalite')
          .locator(en ? 'summary .en-chip' : '.candidate-theme-heading span'),
      ).toHaveText(en ? '2' : '2 fiches');
      for (const id of [
        'zemmour-equilibre-budgetaire-2032',
        'zemmour-septembre-depenses-publiques-50-pourcent-pib',
      ]) {
        await expect(
          rows.locator('a[href="' + record(id) + '"][data-economy="hundred"]'),
        ).toBeVisible();
      }
      await expect(
        page.locator(en ? '#policy-archive' : '#archives-2022'),
      ).toBeVisible();
      await expect(
        page.locator('[data-scope="archive"] .comparison-insight'),
      ).toHaveCount(0);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    });

    test('une mesure hors du premier écran mène à sa fiche et à ses sources', async ({
      page,
    }) => {
      await page.goto(root + 'herlin/');
      const filter = page.getByRole('checkbox', { name: name + ' 1' });
      const card = page.locator(list + ' .comparison-insight');
      await expect(filter).toBeVisible();
      await filter.check();
      await expect(page.locator(list + ' ' + policy + ':visible')).toHaveCount(
        1,
      );
      await expect(card).toHaveAttribute('data-economy', 'speech');
      const target = record('herlin-prelevements-obligatoires');
      await expect(card).toHaveAttribute('href', target);
      await card.press('Enter');
      await expect(page).toHaveURL((url) => url.pathname + url.hash === target);
      await expect(page.locator('.economy-context')).toBeFocused();
    });

    test('pas de filtre sans mesure illustrée', async ({ page }) => {
      for (const id of ['ruffin', 'henin', 'bouamrane']) {
        await page.goto(root + id + '/');
        await expect(page.locator('main h1')).toBeVisible();
        await expect(page.locator('#candidate-chart-filter')).toBeHidden();
        await expect(page.locator(list + ' .comparison-insight')).toHaveCount(
          0,
        );
      }
    });

    test('les propositions et les sources restent accessibles sans JavaScript', async ({
      browser,
      baseURL,
    }) => {
      const page = await browser.newPage({ baseURL, javaScriptEnabled: false });
      try {
        await page.goto(root + 'philippe/');
        await expect(page.locator('#candidate-chart-filter')).toBeHidden();
        if (en)
          await page
            .locator('#theme-fiscalite > details:not([open]) > summary')
            .click();
        const card = page.locator(list + ' .comparison-insight');
        await expect(card).toBeVisible();
        await expect(card).toHaveAttribute(
          'href',
          record('philippe-fiscalite-1'),
        );
        await expect(card.locator('svg[role=img]')).toHaveCount(2);
      } finally {
        await page.close();
      }
    });
  });
}

test('la page de mesures française est conservée et un lien de thème rétablit la navigation', async ({
  page,
}) => {
  await page.goto('/candidats/philippe/?page=2');
  const filter = page.getByRole('checkbox', { name: 'Avec graphique 1' });
  const rows = page.locator('#resultats .measure-row:visible');
  const pager = page.locator('#resultats > [data-pager]');
  await expect(pager).toBeVisible();
  await expect(rows).toHaveCount(12);
  const original = await rows.locator('h4').allTextContents();
  await filter.check();
  await expect(pager).toBeHidden();
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('.comparison-insight')).toHaveAttribute(
    'data-economy',
    'perspectives',
  );
  await filter.uncheck();
  await expect(page).toHaveURL(/\?page=2$/);
  await expect(pager).toBeVisible();
  await expect(rows.locator('h4')).toHaveText(original);
  await filter.check();
  await page.locator('.profile-theme-select summary').click();
  await page.locator('.profile-theme-nav a[href="#theme-retraites"]').click();
  await expect(filter).not.toBeChecked();
  await expect(page.locator('#theme-retraites')).toBeVisible();
});

test('la fiche anglaise rétablit les deux extraits et les thèmes ouverts', async ({
  page,
}) => {
  await page.goto('/en/candidates/herlin/#theme-fiscalite');
  const filter = page.getByRole('checkbox', { name: 'With charts 1' });
  const topic = page.locator('#theme-fiscalite');
  const rows = topic.locator('.en-policy:visible');
  const card = topic.locator('.comparison-insight');
  const opened = page.locator('#policy-topic-list > li:has(> details[open])');
  await expect(rows).toHaveCount(2);
  await expect(card).toBeHidden();
  await topic.locator('summary').first().click();
  const original = await opened.evaluateAll((items) =>
    items.map((item) => item.id),
  );
  await filter.check();
  await expect(card).toBeVisible();
  await expect(rows).toHaveCount(1);
  await filter.uncheck();
  expect(
    await opened.evaluateAll((items) => items.map((item) => item.id)),
  ).toEqual(original);
  await topic.locator('summary').first().click();
  await expect(rows).toHaveCount(2);
  await expect(card).toBeHidden();
});
