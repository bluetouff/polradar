import { expect, test } from '@playwright/test';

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
  const theme = page.getByRole('combobox', { name: 'Thème', exact: true });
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
