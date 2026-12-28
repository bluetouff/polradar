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

test('les titres longs du Radar restent entiers dans le filtre et ses options à 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const path of ['/radar/', '/en/radar/']) {
      await page.goto(path);
      const filter = page.locator('#chron-evenement');
      await filter.scrollIntoViewIfNeeded();
      await expect(filter).toBeEnabled();
      await page.evaluate(() => document.fonts.ready);
      const longest = await filter.evaluate(
        (select: HTMLSelectElement) =>
          Array.from(select.options).reduce((a, b) =>
            a.label.length >= b.label.length ? a : b,
          ).value,
      );
      const singleLineHeight = (await filter.boundingBox())!.height;
      await filter.selectOption(longest);
      await expect(filter).toHaveValue(longest);
      expect((await filter.boundingBox())!.height).toBeGreaterThan(
        singleLineHeight,
      );
      await filter.press('Space');
      await expect(page.locator('#chron-evenement:open')).toBeVisible();
      const option = filter.locator('option:checked');
      const title = await option.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = el.getBoundingClientRect();
        const lines = [...range.getClientRects()];
        return {
          lines: lines.length,
          fits: lines.every(
            (line) => line.left >= box.left && line.right <= box.right,
          ),
        };
      });
      expect(title.lines).toBeGreaterThan(1);
      expect(title.fits).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.locator('#chron-evenement:open')).toHaveCount(0);
      await expect(filter).toBeFocused();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
    }
  }
});

test('le sélecteur de secours du Radar conserve les titres et les liens à 320 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    CSS.supports = (...args: [string, string?]) =>
      args[0] === 'appearance: base-select'
        ? false
        : args[1] === undefined
          ? supports(args[0])
          : supports(args[0], args[1]);
  });
  for (const [path, name] of [
    ['/radar/', 'Événement ou document (facultatif)'],
    ['/en/radar/', 'Event or document (optional)'],
  ]) {
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto(path + '#chronologie');
      const source = page.locator('#chron-evenement');
      const trigger = page.locator(
        '#chron-evenement + [data-radar-legacy-select]',
      );
      await expect(trigger).toBeEnabled();
      await expect(source).toBeHidden();
      const start = await source.inputValue();
      const longest = await source.evaluate(
        (select: HTMLSelectElement) =>
          Array.from(select.options)
            .map(({ label, value }) => ({ label, value }))
            .sort((a, b) => b.label.length - a.label.length)[0],
      );
      await trigger.press('Enter');
      const dialog = page.getByRole('dialog', { name, exact: true });
      await expect(dialog).toBeVisible();
      const choice = dialog.getByRole('button', {
        name: longest.label,
        exact: true,
      });
      const lines = await choice.evaluate((button) => {
        const range = document.createRange();
        range.selectNodeContents(button);
        const bounds = button.getBoundingClientRect();
        return [...range.getClientRects()].filter(
          (line) => line.left >= bounds.left && line.right <= bounds.right,
        ).length;
      });
      expect(lines).toBeGreaterThan(1);
      await choice.press('Enter');
      await expect(dialog).toBeHidden();
      await expect(source).toHaveValue(longest.value);
      await expect(trigger).toHaveText(longest.label);
      await expect(trigger).toBeFocused();
      await page.goBack();
      await expect(source).toHaveValue(start);
      await expect(trigger).not.toHaveText(longest.label);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(320);
    }
  }
});
