import { expect, test } from '@playwright/test';

test('the watchlist keeps the same choices across both editions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/en/candidates/attal/');
  await page
    .getByRole('button', { name: /Follow this candidate.*Gabriel Attal/ })
    .press('Enter');
  await expect(
    page.getByRole('button', { name: /Following.*Gabriel Attal/ }),
  ).toHaveAttribute('aria-pressed', 'true');
  await page
    .locator('.site-navigation')
    .getByRole('link', { name: 'Watchlist' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'My watchlist' }),
  ).toBeVisible();
  await expect(page.locator('#follow-status')).toContainText(
    'followed records',
  );
  await expect(page.locator('#follow-results h3 a').first()).toHaveAttribute(
    'href',
    /^\/en\/records\//,
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.locator('.language-switch').click();
  await expect(page.getByRole('heading', { name: 'Mon suivi' })).toBeVisible();
  await expect(page.locator('#follow-status')).toContainText(
    'fiches dans votre suivi',
  );
});

test('English research folders reopen in French with the same versioned reference', async ({
  page,
}) => {
  const record = '/en/records/attal-simplifier-forages-geothermiques/';
  await page.goto(record);
  const title = await page.getByRole('heading', { level: 1 }).innerText();
  await page.getByRole('button', { name: 'Add to a research folder' }).click();
  await page.getByLabel('New folder name').fill('Geothermal permits');
  await page.getByRole('button', { name: 'Add', exact: true }).press('Enter');
  await expect(page.getByRole('dialog').getByRole('status')).toHaveText(
    'Reference saved in this browser.',
  );
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'My research folders' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Geothermal permits' }),
  ).toBeVisible();
  await expect(
    page.locator('#investigation-references a[href="' + record + '"]'),
  ).toContainText(title);
  await page.locator('.language-switch').click();
  await expect(
    page.getByRole('heading', { name: 'Mes dossiers d’enquête' }),
  ).toBeVisible();
  await expect(
    page.locator('#investigation-references a[href="' + record + '"]'),
  ).toContainText(title);
});

test('six English comparison slots and a saved search reopen with their original criteria', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/en/compare/?left=melenchon&right=attal&topic=immigration');
  const getCandidates = (index: number) =>
    page.getByRole('combobox', { name: 'Candidate ' + index, exact: true });
  await expect(getCandidates(1)).toHaveValue('melenchon');
  await page.getByLabel('Candidates to compare').selectOption('6');
  for (const [i, id] of ['philippe', 'lepen', 'roussel', 'tondelier'].entries())
    await getCandidates(i + 3).selectOption(id);
  await page
    .getByRole('button', { name: 'Compare', exact: true })
    .press('Enter');
  const tabs = page.getByRole('tablist');
  await expect(tabs.getByRole('tab')).toHaveCount(6);
  await tabs.getByRole('tab').first().press('End');
  await expect(
    tabs.getByRole('tab', { name: 'Marine Tondelier' }),
  ).toBeFocused();
  expect(new URL(page.url()).search).toBe('');
  await expect(page).toHaveURL(
    /#comparaison\?theme=immigration&c=melenchon%2Cattal%2Cphilippe%2Clepen%2Croussel%2Ctondelier$/,
  );
  await page
    .getByRole('button', { name: 'Save to my watchlist' })
    .press('Enter');
  await expect(page.locator('[data-compare-status]')).toHaveText(
    'Comparison saved to My watchlist.',
  );
  await page.goto('/en/search/');
  await page.locator('[name=question]').fill('pension reform');
  await page.getByLabel('Search type').selectOption('recherche');
  await page
    .getByRole('button', { name: 'Save to my watchlist' })
    .press('Enter');
  await expect(page.locator('[data-en-search-status]')).toHaveText(
    'Search saved to My watchlist.',
  );
  await page.goto('/en/watchlist/');
  await expect(
    page
      .locator('#saved-views-list')
      .getByRole('link', { name: /pension reform/ }),
  ).toHaveAttribute(
    'href',
    '/en/search/#q-local=pension+reform&mode=recherche',
  );
  const comparison = page
    .locator('#saved-views-list')
    .getByRole('link', { name: /Immigration.*Jean-Luc Mélenchon/ });
  await comparison.click();
  await expect(page.getByRole('tablist').getByRole('tab')).toHaveCount(6);
});

test('the English share card and archive language links stay in context without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/archive/');
    await expect(page.locator('.language-switch')).toHaveAttribute(
      'href',
      '/mesures/#scope=archive&archives=1',
    );
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute(
      'content',
      /Candidates, proposals and polls/,
    );
    await expect(
      page.getByRole('navigation', { name: 'Share this page' }),
    ).toBeVisible();
    await page.goto('/en/briefs/editions/');
    await expect(page.locator('.language-switch')).toHaveAttribute(
      'href',
      '/breves/',
    );
    await page.goto('/en/polls/cluster17-2026-11-09/');
    await expect(page.locator('.language-switch')).toHaveAttribute(
      'href',
      /^\/sondages\/#enquete=/,
    );
  } finally {
    await context.close();
  }
});
