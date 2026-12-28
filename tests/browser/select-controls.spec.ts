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
    await expect(select).toHaveCSS('background-image', /chevron-down-light/);
  }
  const select = page.locator(controls.at(-1)![1]);
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(select).toHaveCSS('background-image', /chevron-down[._-]/);
  await page.emulateMedia({ forcedColors: 'active' });
  await expect(select).toHaveCSS('appearance', 'auto');
  await expect(select).toHaveCSS('background-image', 'none');
});

test('les options des filtres du Radar tiennent à 320 px en FR et EN', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const path of ['/radar/signaux/', '/en/radar/signals/']) {
      await page.goto(path);
      const filters = page.locator('#rs-filters');
      await expect(filters).toBeVisible();
      for (const tab of await page.locator('[data-rs-tab]').all()) {
        await tab.press('Enter');
        await expect(tab).toHaveAttribute('aria-current', 'page');
        const options = await filters.evaluate(async (container) => {
          await document.fonts.ready;
          const text = document.createElement('canvas').getContext('2d')!;
          return Array.from(container.querySelectorAll('select')).flatMap(
            (select) => {
              const style = getComputedStyle(select);
              text.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
              const available =
                select.clientWidth -
                parseFloat(style.paddingLeft) -
                parseFloat(style.paddingRight);
              return Array.from(select.options, (option) => ({
                label: option.label,
                remaining: available - text.measureText(option.label).width,
              }));
            },
          );
        });
        expect(options.length).toBeGreaterThan(0);
        const clipped = options.filter((option) => option.remaining < 0);
        expect(
          clipped,
          `${path} ${colorScheme} ${await tab.innerText()}`,
        ).toEqual([]);
      }
    }
  }
});
