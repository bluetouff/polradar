import { expect, test, type Locator } from '@playwright/test';
import sharp from 'sharp';

test.use({ colorScheme: 'dark', reducedMotion: 'reduce' });

// A computed filter can still point to a missing SVG definition. Check the
// painted paper and both series, including images produced after page load.
async function palette(image: Locator) {
  const rgb = await sharp(await image.screenshot())
    .removeAlpha()
    .raw()
    .toBuffer();
  let paper = 0,
    signal = 0,
    silver = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const [r, g, b] = [rgb[i], rgb[i + 1], rgb[i + 2]];
    if (r < 48 && g < 48 && b < 48) paper++;
    if (r > 240 && g < 125 && b < 130) signal++;
    if (r > 155 && r === g && r === b) silver++;
  }
  return {
    dark: paper > rgb.length / 6,
    signal: signal > 50,
    silver: silver > 50,
  };
}

const carbon = { dark: true, signal: true, silver: true };

test('le Studio et son zoom adaptent les deux parts de CSG sans retoucher le fichier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/studio/#fiscalite-csg');
  const chart = page.locator('#studio-img');
  const code = page.locator('#studio-code');
  await expect(code).toHaveValue(/<figure>/);
  await expect(chart).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
  const original = await chart.getAttribute('src');
  const snippet = await code.inputValue();
  await expect.poll(() => palette(chart)).toEqual(carbon);
  const zoom = page.locator('#studio-zoom-open');
  await zoom.press('Enter');
  await expect
    .poll(() => palette(page.locator('#studio-zoom-image')))
    .toEqual(carbon);
  await page.keyboard.press('Escape');
  await expect(zoom).toBeFocused();
  await page.locator('.appearance-toggle').press('Enter');
  await expect(chart).toHaveCSS('filter', 'none');
  expect((await palette(chart)).dark).toBe(false);
  await expect(chart).toHaveAttribute('src', original!);
  await expect(code).toHaveValue(snippet);
});

test('la paie et les deux aperçus d’intégration ont des séries distinctes et retrouvent leurs couleurs à l’impression', async ({
  page,
}) => {
  await page.goto('/questions/fiscalite-csg-salaires/');
  const chart = page.locator('.terrain-duo figure img');
  await expect.poll(() => palette(chart)).toEqual(carbon);
  await page.locator('#integrer > summary').press('Enter');
  await expect
    .poll(() => palette(page.locator('.preview-live img')))
    .toEqual(carbon);
  await page.locator('[data-mode="figee"] > summary').press('Enter');
  const frozen = page.locator('.preview-fixed img');
  await expect.poll(() => palette(frozen)).toEqual(carbon);
  await page.emulateMedia({ media: 'print' });
  await expect(chart).toHaveCSS('filter', 'none');
  await expect(frozen).toHaveCSS('filter', 'none');
});

test('les cinq classes de la carte des médecins concordent avec la légende et la sélection', async ({
  page,
}) => {
  await page.goto('/questions/sante-installation-medecins/');
  const colors = (items: Locator) =>
    items.evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).fill));
  const key = await colors(page.locator('.terrain-legend rect'));
  expect(new Set(key).size).toBe(5);
  for (const fill of key) expect(fill).toMatch(/^rgb\((\d+), \1, \1\)$/);
  expect(new Set(await colors(page.locator('[id^="apl-dep-"]')))).toEqual(
    new Set(key),
  );
  const department = page.getByRole('combobox', {
    name: 'Consulter un département',
  });
  await department.selectOption('28');
  await expect(
    page.locator('.terrain-map g > path:last-child'),
  ).toHaveAttribute('id', 'apl-dep-28');
  await department.selectOption('974');
  const selected = page.locator('.terrain-map .selected-area');
  await expect(selected).toHaveCSS('stroke', 'rgb(255, 102, 107)');
  expect(await colors(selected)).toEqual(
    await colors(page.locator('#department-value .is-active rect')),
  );
});
