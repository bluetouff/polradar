import { expect, test } from '@playwright/test';

test('le dossier retraite relie la une, les profils, la proposition et la source', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/');
  const home = page.getByRole('region', { name: 'Retraites par génération' });
  await home
    .getByRole('link', { name: 'Comparer les propositions sur les retraites' })
    .click();
  await expect(page).toHaveURL('/comparer/retraites/');
  const proposals = page.locator('.retirement-target-list');
  const philippe = proposals
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'Édouard Philippe' }) });
  await philippe
    .getByRole('link', { name: /^Fiche/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/mesures\/philippe-retraites-1\//);
  await expect(page.locator('#reference-philippe-pension > a')).toHaveAttribute(
    'href',
    /^https:\/\/www\.edouardphilippe\.fr\/programme\/retraites/,
  );
  await expect(
    page.getByRole('heading', { name: 'Versions de la fiche' }),
  ).toHaveAttribute('id', 'versions-de-la-fiche');
  await page
    .locator('.breadcrumbs')
    .getByRole('link', { name: 'Édouard Philippe' })
    .click();
  const overview = page.getByRole('region', {
    name: 'Propositions de campagne',
  });
  const featured = overview.getByRole('listitem').filter({
    has: page.getByRole('heading', { name: /65 ans et 45 annuités/ }),
  });
  await expect(
    featured.getByRole('link', { name: 'Source citée' }),
  ).toHaveAttribute(
    'href',
    /^https:\/\/www\.edouardphilippe\.fr\/programme\/retraites/,
  );
  await featured
    .getByRole('link', { name: 'Comparer sur ce sujet' })
    .press('Enter');
  await expect(page.locator('#comparaison-philippe')).toBeVisible();
  await expect(page.locator('#compare-question')).toHaveValue(
    'retraites-conditions-depart',
  );
});

test('les entrées documentaires sont disponibles aussi en anglais', async ({
  page,
}) => {
  await page.goto('/en/');
  await expect(
    page
      .getByRole('region', { name: 'Retirement rules by generation' })
      .getByRole('link'),
  ).toHaveAttribute('href', '/en/compare/retirement-age/');
  await page.goto('/en/compare/');
  const examples = page.getByRole('navigation', {
    name: 'Example comparisons',
  });
  await expect(
    examples.getByRole('link', { name: 'Policy answers and sources' }).first(),
  ).toHaveAttribute('href', '/en/questions/retraites-conditions-depart/');
});
