import { test, expect } from '@playwright/test';

test('le sélecteur par portrait et les listes forment une seule sélection', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.goto('/comparer/');
  await page.locator('#portrait-gallery summary').press('Enter');
  const faces = page.locator('#portrait-strip [data-face]');
  const selects = page.locator('.compare-person select:visible');
  await expect(faces.first()).toHaveAttribute('aria-pressed', 'false');
  await faces.nth(0).press('Enter');
  await faces.nth(1).click();
  const first = (await faces.nth(0).getAttribute('data-face'))!;
  const second = (await faces.nth(1).getAttribute('data-face'))!;
  await expect(selects.first()).toHaveValue(first);
  await expect(selects.last()).toHaveValue(second);
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await expect(page.locator('.comparison-card .face-photo')).toHaveCount(2);
  await page.locator('.quick-subject').selectOption('climat');
  await expect(page.locator('#compare-theme')).toHaveValue('climat');
  await expect(page.locator('#comparison-theme-title')).toContainText('Climat');
  await faces.first().click();
  await expect(selects.first()).toHaveValue(second);
  await expect(selects.last()).toHaveValue('');
  await page.goBack();
  await expect(faces.first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('[data-scroll="1"]').press('Enter');
  await expect
    .poll(() => page.locator('#portrait-strip').evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.locator('.quick-subject').selectOption('travail');
  await expect(page.locator('#compare-theme')).toHaveValue('travail');
  await expect(page.locator('#comparison-theme-title')).toContainText(
    'Travail',
  );
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await page.locator('#compare-form button[type=submit]').click();
  await expect(page.locator('#comparison-theme-title')).toBeFocused();
  await expect(page.locator('#comparison-theme-title')).toBeInViewport();
  await page.locator('#comparison-edit').press('Enter');
  await expect(page.locator('#compare-form')).toBeFocused();
  await expect(page.locator('#compare-form')).toBeInViewport();
  await expect(selects.first()).toHaveValue(first);
  await expect(selects.last()).toHaveValue(second);
});

test('la pagination des interventions reste utilisable au clavier et après filtrage', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto('/debats/');
  const groups = page.locator('[data-debate-group]:visible');
  await expect(groups).toHaveCount(12);
  const jump = page.locator('#interventions .pager-jump input').last();
  await jump.fill('3');
  await jump.press('Enter');
  await expect(page).toHaveURL(/page=3/);
  await expect(page.locator('#interventions')).toBeFocused();
  await expect(groups).toHaveCount(12);
  await page.reload();
  await expect(jump).toHaveAttribute('placeholder', '3');
  const query = page.locator('input[name=words]');
  await query.fill('zzzzzzzzzz');
  await expect(groups).toHaveCount(0);
  await expect(page.locator('#debate-count')).toContainText('Aucun passage');
  await page.getByRole('button', { name: 'Effacer les filtres' }).click();
  await expect(groups).toHaveCount(12);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test('un lien vers le dernier jeu de données ouvre sa page', async ({
  page,
}) => {
  await page.goto('/donnees/');
  const rows = page.locator('.datasets > section');
  const end = rows.last();
  await expect(end).toBeHidden();
  const id = await end.getAttribute('id');
  await page.goto('/donnees/#' + id);
  await expect(end).toBeVisible();
  await end.locator('summary').press('Enter');
  await expect(end.locator('dl')).toBeVisible();
  await page.reload();
  await expect(end).toBeVisible();
});

test('le curseur d’une série parcourt ses observations sans changer la dernière valeur publiée', async ({
  page,
}) => {
  await page.goto('/economie/inflation/');
  const slider = page.locator('.observation-picker input');
  const last = await slider.getAttribute('aria-valuetext');
  expect(last).toBeTruthy();
  const published = await page
    .locator('.economy-detail .economy-reading')
    .innerText();
  await slider.press('Home');
  await expect(slider).not.toHaveAttribute('aria-valuetext', last!);
  await slider.press('End');
  await expect(slider).toHaveAttribute('aria-valuetext', last!);
  expect(
    await page.locator('.economy-detail .economy-reading').innerText(),
  ).toBe(published);
});
