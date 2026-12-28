import { expect, test } from '@playwright/test';

test('les menus natifs réservent la même place au chevron en FR et EN', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.emulateMedia({ colorScheme: 'dark' });
  const controls = [
    ['/radar/signaux/', '#rs-jours'],
    ['/en/radar/signals/', '#rs-jours'],
    ['/economie/simulateurs/electricite/', '#tariff-option'],
    ['/en/simulators/electricity-taxes/', '#tariff-option'],
    ['/en/votes/', '.dossier-picker [data-vote-candidate]'],
  ];
  for (const [path, selector] of controls) {
    await page.goto(path);
    const select = page.locator(selector);
    await expect(select).toBeVisible();
    await expect(select).toHaveCSS('padding-inline-end', '44.8px');
    await expect(select).toHaveCSS('background-position-x', /14\.4px/);
    await expect(select).toHaveCSS(
      'background-image',
      /data:image\/svg\+xml.*fafafa/i,
    );
  }
  const select = page.locator(controls.at(-1)![1]);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(select).toHaveCSS(
    'background-image',
    /data:image\/svg\+xml.*202a32/i,
  );
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(select).toHaveCSS('appearance', 'auto');
  await expect(select).toHaveCSS('background-image', 'none');
});
