import { expect, test } from '@playwright/test';

test('le patrimoine est accessible depuis la liste puis la fiche candidat', async ({
  page,
}) => {
  await page.goto('/candidats/');
  await page
    .getByRole('link', { name: 'Consulter le patrimoine déclaré' })
    .click();
  await expect(page).toHaveURL(/\/patrimoine\/$/);
  await page
    .getByRole('link', { name: /Jean-Luc Mélenchon/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Patrimoine déclaré de Jean-Luc Mélenchon',
  );
  const chart = page.getByRole('figure', {
    name: 'Immobilier détenu directement',
  });
  await expect(chart.getByRole('table')).toContainText(/1\s370\s000/);
  await expect(
    page.getByRole('link', { name: /Archive de la publication HATVP/ }),
  ).toHaveCount(2);
  await page.getByRole('link', { name: 'Fiche candidat' }).click();
  await expect(
    page
      .getByRole('navigation', { name: 'Dans ce dossier' })
      .getByRole('link', { name: 'Patrimoine déclaré' }),
  ).toBeVisible();
});

test('depuis l’accueil mobile, le patrimoine s’ouvre au clavier sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/');
    const entry = page.getByRole('main').getByRole('link', {
      name: /Patrimoine déclaré/,
    });
    await entry.focus();
    await expect(entry).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Patrimoine déclaré',
    );
    await page
      .getByRole('link', { name: /Jean-Luc Mélenchon/ })
      .first()
      .click();
    const graph = page.locator('.patrimoine-plot').first();
    const bounds = await graph.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
  } finally {
    await context.close();
  }
});

test('la fiche relie les déclarations gouvernementales et le mandat municipal à leurs sources', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/candidats/philippe/');
  const navigation = page.getByRole('navigation', { name: 'Dans ce dossier' });
  await expect(
    navigation.getByRole('link', { name: 'Mandat municipal' }),
  ).toHaveAttribute('href', '/patrimoine/#municipales-philippe');
  await navigation.getByRole('link', { name: 'Patrimoine déclaré' }).click();
  await expect(
    page.getByRole('figure', { name: 'Dettes déclarées' }),
  ).toContainText(/610\s681/);
  await page.goto('/candidats/bouamrane/');
  await page.getByRole('link', { name: 'Mandat municipal' }).press('Enter');
  const municipal = page.locator('#municipales-bouamrane');
  await expect(municipal).toContainText('Maire de Saint-Ouen-sur-Seine');
  await expect(
    municipal.getByRole('link', { name: /conseil départemental/ }),
  ).toHaveAttribute('href', /dim30508-departement-93\.pdf$/);
  const lyon = page.locator('#municipales-doucet');
  await expect(
    lyon.getByRole('link', { name: /mandat municipal · 7 juin 2026/ }),
  ).toHaveAttribute('href', /di36307-commune-lyon\.pdf$/);
  expect(await page.locator('html').evaluate((node) => node.scrollWidth)).toBe(
    320,
  );
});
