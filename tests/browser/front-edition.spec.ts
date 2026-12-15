import { expect, test } from '@playwright/test';

const savedKey = 'polradar.follow.saved.v1';

for (const lang of ['fr', 'en']) {
  const en = lang === 'en';
  const home = en ? '/en/' : '/';
  const watch = en ? '/en/watchlist/' : '/suivi/';
  const poll = en ? '/en/polls/other-studies/' : '/sondages/enquetes/';
  const calendar = en ? '/en/election-calendar/' : '/reperes/';
  test(
    'La Une passe du calendrier aux brèves et les retrouve dans le suivi · ' +
      lang,
    async ({ page, context }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const other = await context.newPage();
      await other.goto(watch);
      await page.goto(home);
      const save = page.locator('.cover-save');
      const choices = page.locator('.home-brief h3 button');
      const preview = page.locator('#front-preview');
      await expect(choices).toHaveCount(4);
      await expect(page.locator('#enjeux-premier-tour')).toHaveCount(0);
      if (!en) {
        await expect(choices.nth(1)).toHaveAttribute('aria-pressed', 'true');
        await choices.first().press('Enter');
      }
      await expect(preview.locator('a:visible')).toHaveAttribute(
        'href',
        calendar,
      );
      await save.click();
      const list = other.locator('#saved-views-list');
      const shortcut = other.locator(
        '.follow-workspace-bar a[href="#saved-views"]',
      );
      await expect(shortcut).toBeVisible();
      await expect(list.locator('a')).toHaveAttribute('href', calendar);
      const first = page.locator('.home-brief-lead');
      const path = await first.locator('h3 a').getAttribute('href');
      await choices.nth(1).press('Enter');
      await expect(choices.nth(1)).toBeFocused();
      await expect(choices.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect(preview.locator('.cover-story h2')).toHaveText(
        await choices.nth(1).innerText(),
      );
      await expect(
        preview.locator('a.cover-read:visible').last(),
      ).toHaveAttribute('href', path!);
      await expect(preview.locator('img.feature-drawing')).toHaveAttribute(
        'src',
        (await first.locator('img').getAttribute('src'))!,
      );
      await expect(save).toHaveAttribute('aria-pressed', 'false');
      await save.press('Space');
      await expect(list.locator('li')).toHaveCount(2);
      await expect(list.locator('a').first()).toHaveAttribute('href', path!);
      await page.reload();
      await expect(save).toHaveAttribute('aria-pressed', 'true');
      await choices.nth(1).click();
      await expect(save).toHaveAttribute('aria-pressed', 'true');
      await list.locator('li button').first().click();
      await expect(save).toHaveAttribute('aria-pressed', 'false');
      await choices.first().click();
      await expect(preview.locator('h1')).toBeVisible();
      await save.click();
      await expect(other.locator('#saved-views')).toBeHidden();
      await expect(shortcut).toBeHidden();
      await expect
        .poll(() => page.evaluate((k) => localStorage.getItem(k), savedKey))
        .toBeNull();
      await other.close();
    },
  );

  test(
    'La notice retrouve la ligne sélectionnée et le document source · ' + lang,
    async ({ page }) => {
      await page.goto(poll);
      const focus = page.locator('#enjeux-premier-tour');
      const detail = focus.locator('details');
      await expect(focus.locator('a[href*=".pdf"]')).toHaveAttribute(
        'href',
        /10424-.*\.pdf#page=17$/,
      );
      await expect(focus).toContainText('944');
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await focus.locator('.issue-topics button').nth(1).press('Enter');
        await expect(focus.locator('.issue-figure:visible')).toHaveText(
          /52\s*%/,
        );
        await focus.locator('.issue-figure:visible').click();
        await expect(detail).toHaveJSProperty('open', true);
        await expect(focus.locator('tr.highlight td')).toHaveText([
          /51\s*%/,
          /52\s*%/,
        ]);
        await focus.locator('.issue-topics button').nth(2).click();
        await expect(focus.locator('tr.highlight td')).toHaveText([
          /49\s*%/,
          /50\s*%/,
        ]);
        await detail.locator('summary').press('Enter');
        await expect(detail).toHaveJSProperty('open', false);
        await expect(focus.locator('.issue-figure:visible')).toHaveText(
          /50\s*%/,
        );
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
          .toBeLessThanOrEqual(width);
      }
    },
  );
}

test('Le glissement est horizontal et les transitions respectent la réduction des animations', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const choices = page.locator('.home-brief h3 button');
  await expect(choices.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await choices.first().press('Enter');
  await expect(choices.first()).toHaveAttribute('aria-pressed', 'true');
  const art = page.locator('.cover-art');
  const box = (await art.boundingBox())!;
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  for (const [dx, dy, index] of [
    [-18, 54, 0],
    [-100, 2, 1],
    [98, 1, 0],
  ]) {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy);
    await page.mouse.up();
    await expect(choices.nth(index)).toHaveAttribute('aria-pressed', 'true');
    expect(await art.evaluate((el) => el.getAnimations().length)).toBe(0);
  }
  await page.goto('/sondages/enquetes/');
  await page.locator('#issue-results summary').press('Enter');
  await expect(page.locator('#issue-results table')).toBeVisible();
  expect(
    await page
      .locator('#issue-results')
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
  ).toBe(0);
});

test('La lecture locale refuse les paramètres externes et signale un stockage indisponible', async ({
  page,
}) => {
  await page.addInitScript((key) => {
    localStorage.setItem(
      key,
      JSON.stringify([
        { kind: 'reading', parameters: 'brief=../test', title: 'invalide' },
        {
          kind: 'reading',
          parameters: 'brief=https://example.com',
          title: 'externe',
        },
        {
          kind: 'reading',
          parameters: 'calendar=1&url=https://example.com',
          title: '<mark>lecture</mark>',
        },
      ]),
    );
  }, savedKey);
  await page.goto('/suivi/');
  const links = page.locator('#saved-views-list a');
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute('href', '/reperes/');
  await expect(links).toContainText('<mark>lecture</mark>');
  await expect(links.locator('mark')).toHaveCount(0);
  await page.goto('/');
  await page.locator('.home-brief-lead button').click();
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('QuotaExceededError');
    };
  });
  await page.locator('.cover-save').click();
  await expect(page.locator('.cover-save')).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(page.locator('.cover-status')).toContainText('indisponible');
});

test('Sans script la notice, les liens des brèves et les dates restent accessibles', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 740 },
  });
  try {
    await page.goto('/');
    await expect(page.locator('.home-brief h3 a:visible')).toHaveCount(4);
    await expect(page.locator('.cover-save')).toBeHidden();
    await page.goto('/sondages/enquetes/');
    const panel = page.locator('#issue-results');
    await panel.locator('summary').press('Enter');
    await expect(panel.locator('tbody tr')).toHaveCount(3);
    await expect(panel.locator('table')).toBeVisible();
  } finally {
    await page.close();
  }
});
