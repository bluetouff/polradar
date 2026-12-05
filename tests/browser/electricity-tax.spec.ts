import { test, expect } from '@playwright/test';
const path = '/economie/simulateurs/electricite/';
test('les taxes se calculent localement, au clavier et sur petit écran', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(path);
  const volume = page.getByRole('textbox', {
    name: 'Consommation en kWh par an',
  });
  const out = page.locator('#energy-output');
  await expect(page.locator('#energy-base')).toHaveText(/440,22/);
  const transmission = page.getByRole('slider', { name: /Part de la baisse/ });
  await expect(transmission).toHaveValue('100');
  await expect(out.locator('[data-difference]').first()).toHaveText(/49,05/);
  await expect(
    out.locator('[data-case="labib-fiscalite-tva-progressivite"]'),
  ).toContainText(/hors abonnement et avant l’impôt de remplacement/);
  await transmission.press('Home');
  await expect(out.locator('[data-difference]').first()).toHaveText(/^0\s*€/);
  await transmission.press('ArrowRight');
  await expect(out.locator('[data-difference]').first()).toHaveText(/0,49/);
  await transmission.press('End');
  await expect(out.locator('[data-difference]').first()).toHaveText(/49,05/);
  await page.getByRole('button', { name: /4.000 kWh/ }).focus();
  await page.keyboard.press('Enter');
  await expect(volume).toHaveValue('4000');
  await expect(page.locator('#power')).toHaveValue('9');
  await expect(page.locator('#energy-base')).toHaveText(/794/);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await volume.fill('5 000');
  await volume.press('Enter');
  await expect(out.locator('[data-difference]').first()).toHaveText(/111,48/);
  await volume.fill('-4');
  await volume.press('Enter');
  await expect(out).toBeHidden();
  await expect(volume).toBeFocused();
  await expect(volume).toHaveAttribute('aria-invalid', 'true');
  await volume.fill('0');
  await volume.press('Enter');
  await expect(out).toBeVisible();
  await expect(page.locator('#energy-base')).toHaveText(/^0\s*€/);
  await volume.fill('2200');
  await volume.press('Enter');
  await transmission.press('Home');
  await transmission.press('ArrowRight');
  await transmission.press('End');
  await expect(out.locator('[data-difference]').first()).toHaveText(/49,05/);
  await expect(page.locator('#energy-context')).toContainText(
    'tarif du 1er août 2026',
  );
  expect(requests).toEqual([]);
  await page
    .getByText('Finances publiques et financement', { exact: true })
    .click();
  await expect(
    page.getByRole('link', { name: /Calcul du parti/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
test('les heures creuses et le calcul combiné utilisent la facture du profil choisi', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(path);
  const total = page.getByRole('textbox', {
    name: 'Consommation en kWh par an',
  });
  const offPeak = page.getByRole('textbox', {
    name: 'Dont kWh en heures creuses',
  });
  const power = page.getByRole('combobox', { name: 'Puissance souscrite' });
  await expect(offPeak).toBeHidden();
  await page
    .getByRole('combobox', { name: 'Option tarifaire' })
    .selectOption('off-peak');
  await power.selectOption('36');
  await total.fill('4000');
  await offPeak.fill('4001');
  await offPeak.press('Enter');
  await expect(offPeak).toBeFocused();
  await expect(offPeak).toHaveAttribute('aria-invalid', 'true');
  await offPeak.fill('1500');
  await page
    .getByRole('checkbox', { name: 'Inclure l’abonnement dans les totaux' })
    .check();
  await offPeak.press('Enter');
  await expect(page.locator('#energy-base')).toHaveText(/1\s424,54/);
  await expect(page.locator('#energy-combined-gain')).toHaveText(/171,91/);
  await expect(page.locator('#energy-subscription-total')).toContainText(
    '650,69',
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole('combobox', { name: 'Option tarifaire' })
    .selectOption('base');
  await expect(offPeak).toBeHidden();
  await expect(power).toHaveValue('6');
});
test('le registre relie une proposition à sa version et au bon scénario', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/scenarios-economiques.json');
  expect(response.ok()).toBe(true);
  const { version, sourceCommit, electricite, csg, retraites } =
    await response.json();
  expect(version).toBe(1);
  expect(sourceCommit).toMatch(/^[a-f0-9]{40}$/);
  expect(electricite.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  expect(retraites.legalSources.length).toBeGreaterThan(0);
  const amendment = electricite.policies.find(
    (row: { source: string }) => row.source === 'an-lepen-i635-tva-energies',
  );
  expect(amendment.revision).toBe(1);
  expect(amendment.status).toContain('rejeté');
  expect(amendment.passage).toBeTruthy();
  await page.goto(
    '/mesures/' + amendment.measure + '/#version-' + amendment.revision,
  );
  await expect(page.locator('#version-1')).toBeVisible();
  const links = page.getByRole('region', { name: 'Scénarios économiques' });
  await expect(
    links.getByRole('link', { name: 'Électricité' }),
  ).toHaveAttribute('href', path);
  expect(
    csg.policies.map((row: { measure: string }) => row.measure),
  ).not.toContain('/mesures/glucksmann-csg-salaires/');
  await page.goto('/economie/scenarios/csg/');
  const reference = page.locator(
    'a[href^="/mesures/glucksmann-csg-salaires/#version-"]',
  );
  await expect(reference.first()).toHaveAttribute('href', /\/#version-\d+$/);
});
test('le comparateur et Mon quotidien ouvrent le répertoire des scénarios', async ({
  page,
}) => {
  for (const route of ['/comparer/', '/economie/simulateurs/']) {
    await page.goto(route);
    await page
      .getByRole('link', { name: 'Scénarios économiques', exact: true })
      .click();
    await expect(page).toHaveURL(/\/economie\/scenarios\/$/);
    const subjects = page.getByRole('list', { name: 'Choisir un scénario' });
    await expect(
      subjects.getByRole('link', { name: /^Électricité/ }),
    ).toHaveAttribute('href', path);
    await expect(
      subjects.getByRole('link', { name: /^CSG sur les salaires/ }),
    ).toHaveAttribute('href', '/economie/scenarios/csg/');
    await expect(
      subjects.getByRole('link', { name: /^Retraites/ }),
    ).toHaveAttribute('href', '/comparer/retraites/');
    await expect(
      subjects.getByRole('link', { name: /^Dette publique/ }),
    ).toHaveAttribute('href', '/economie/scenarios/dette/');
    await expect(
      subjects.getByRole('link', { name: /^Impôt sur le revenu/ }),
    ).toHaveAttribute('href', '/economie/scenarios/impot-revenu/');
    await expect(
      subjects.getByRole('link', { name: /^Recettes et dépenses publiques/ }),
    ).toHaveAttribute('href', '/economie/simulateur-budgetaire/');
  }
});
test('le résultat et ses sources sont lisibles sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const p = await ctx.newPage();
    await p.goto(path);
    await expect(p.locator('#energy-form')).toBeHidden();
    await expect(p.locator('#energy-output article')).toHaveCount(3);
    await expect(
      p.getByText('Amendement rejeté le 2 novembre 2026', { exact: false }),
    ).toBeVisible();
    await p.getByText('Tarifs, méthode et documents d’origine').click();
    await expect(
      p.getByRole('link', { name: 'Tarif Base (CSV)' }),
    ).toBeVisible();
  } finally {
    await ctx.close();
  }
});
