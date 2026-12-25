import { expect, test } from '@playwright/test';

test('la recherche signale une candidature retirée et retrouve ses archives', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/recherche/#q=Karim+Bouamrane');
  const results = page.locator('#search-results');
  const profile = results.getByRole('article').filter({
    has: page.getByRole('link', { name: 'Karim Bouamrane', exact: true }),
  });
  await expect(
    profile.getByText('Candidature retirée', { exact: true }),
  ).toBeVisible();
  await page.locator('#search-options summary').press('Enter');
  const candidate = page.getByRole('combobox', {
    name: 'Candidat',
    exact: true,
  });
  await expect(candidate.locator('option[value="bouamrane"]')).toHaveText(
    'Karim Bouamrane · Candidature retirée',
  );
  await expect(candidate.locator('option[value="tondelier"]')).toHaveText(
    'Marine Tondelier · Candidature retirée',
  );
  await expect(candidate.locator('option[value="attal"]')).toHaveText(
    'Gabriel Attal',
  );

  await page.goto('/recherche/#q=CSG&candidate=bouamrane&type=mesure');
  const chip = page.getByRole('button', {
    name: 'Retirer le filtre Karim Bouamrane · Candidature retirée',
  });
  await expect(chip).toBeVisible();
  const measure = results.locator(
    'a[href="/mesures/bouamrane-baisser-csg-jusquau-salaire-median/"]',
  );
  await expect(measure).toBeVisible();
  expect(await page.locator('html').evaluate((node) => node.scrollWidth)).toBe(
    320,
  );

  await page.goto('/recherche/#candidate=bouamrane&type=sondage');
  const poll = results.locator(
    'a[href="/sondages/#enquete=opinionway-2026-11-12-10371-p13"]',
  );
  await expect(poll).toBeVisible();
  await poll.press('Enter');
  await expect(page).toHaveURL(
    '/sondages/#enquete=opinionway-2026-11-12-10371-p13',
  );
});

test('les filtres actifs se retirent au clavier sans perdre la requête', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const q = 'suppression de la CSG';
  await page.goto(
    '/recherche/#' +
      new URLSearchParams({ q, candidate: 'attal', type: 'territoire' }),
  );
  const query = page.getByRole('searchbox');
  const filters = page.getByRole('list', { name: 'Filtres actifs' });
  const empty = page.getByRole('heading', { name: 'Aucun résultat' });
  await expect(empty).toBeVisible();
  await page.getByRole('link', { name: 'Aller au contenu' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#contenu')).toBeFocused();
  await expect(query).toHaveValue(q);
  await expect(empty).toBeVisible();
  await page.locator('#search-options summary').click();
  const local = filters.getByRole('button', {
    name: 'Retirer le filtre Données locales',
  });
  await local.focus();
  await page.keyboard.press('Enter');
  await expect(query).toBeFocused();
  await expect(query).toHaveValue(q);
  await expect(local).toHaveCount(0);
  await expect(
    filters.getByRole('button', { name: 'Retirer le filtre Gabriel Attal' }),
  ).toBeVisible();
  await expect(page.locator('#search-results')).toContainText('CSG');

  await page.locator('#search-options summary').click();
  await page.locator('select[name=type]').selectOption('territoire');
  await expect(empty).toBeVisible();
  await page
    .getByRole('button', { name: 'Retirer les filtres', exact: true })
    .click();
  await expect(query).toHaveValue(q);
  await expect(filters).toBeHidden();
  await expect(page.locator('#search-results')).toContainText('CSG');
  expect(
    await page.locator('html').evaluate((node) => node.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('la recherche trouve les fiches dans leur thème transversal', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/recherche.json');
  expect(response.ok()).toBe(true);
  const entries: { id: string; theme: string; themes?: string[] }[] =
    await response.json();

  for (const { candidate, id, theme, q } of [
    {
      candidate: 'zemmour',
      id: 'zemmour-suppression-arcom',
      theme: 'numerique',
      q: 'liberté d’expression',
    },
    {
      candidate: 'melenchon',
      id: 'melenchon-ogm-ntg',
      theme: 'agriculture',
      q: 'OGM',
    },
  ]) {
    const measure = entries.find((entry) => entry.id === 'mesure-' + id);
    expect(measure?.theme).toBeTruthy();
    expect(measure?.themes).toContain(theme);
    const filters = new URLSearchParams({
      candidate,
      theme,
      q,
      type: 'mesure',
    });
    await page.goto('/recherche/#' + filters);
    await expect(
      page.locator(`#search-results a[href="/mesures/${id}/"]`),
    ).toBeVisible();
  }
});

test('le comparateur retrouve les mêmes propositions dans les thèmes transversaux', async ({
  page,
}) => {
  await page.goto('/comparer/?theme=numerique&c=glucksmann,melenchon');
  const theme = page.getByRole('combobox', {
    name: 'Sujet de la comparaison',
    exact: true,
  });
  await expect(theme).toHaveValue('numerique');
  const partyMeasure = page.locator(
    '#comparaison-glucksmann a[href="/mesures/ps-durcir-les-regles-europeennes-applicables-aux-grandes-plateformes/"]',
  );
  await expect(partyMeasure).toBeVisible();
  await expect(page.locator('#comparaison-glucksmann')).toContainText(
    'Parti socialiste',
  );

  await theme.selectOption('agriculture');
  await expect(page).toHaveURL(/\?theme=agriculture&c=glucksmann%2Cmelenchon$/);
  await expect(
    page.locator(
      '#comparaison-melenchon a[href="/mesures/melenchon-ogm-ntg/"]',
    ),
  ).toBeVisible();
  await expect(partyMeasure).toHaveCount(0);
});
