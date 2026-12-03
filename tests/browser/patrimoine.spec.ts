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
