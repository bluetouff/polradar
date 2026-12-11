import { expect, test } from '@playwright/test';

test.describe('English documentary directory without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 900 } });

  test('reaches the same Eurostat reading and preserves the language switch', async ({
    page,
  }) => {
    await page.goto('/en/');
    const signals = page.getByRole('region', { name: 'Economic indicators' });
    await expect(signals.locator('.economy-card')).toHaveCount(4);
    await signals.getByRole('link', { name: 'GDP growth' }).press('Enter');
    await expect(page).toHaveURL(/\/en\/economy\/croissance\/$/);
    await expect(
      page.getByRole('heading', { name: 'GDP growth', level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole('img', {
        name: /GDP growth, from Q\d \d{4} to Q\d \d{4}/,
      }),
    ).toBeVisible();
    await page.locator('#observations > summary').press('Enter');
    await expect(
      page.getByRole('table', { name: 'GDP growth · % quarter on quarter' }),
    ).toBeVisible();
    const enValue = await page.locator('.economy-reading strong').innerText();
    await page.getByRole('link', { name: 'Français', exact: true }).click();
    await expect(page).toHaveURL(/\/economie\/croissance\/$/);
    expect(
      (await page.locator('.economy-reading strong').innerText()).replace(
        ',',
        '.',
      ),
    ).toBe(enValue);
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr/en/economy/croissance/');
  });

  test('opens a 2022 record and verifies the English export carries its reviewed version', async ({
    page,
    request,
  }) => {
    const id = 'lassalle-hopital-40-minutes-2022';
    await page.goto('/en/coverage/');
    const count = page.locator('.distribution li b').first();
    expect(
      await count.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    await page
      .getByRole('link', { name: 'Browse the 2022 policy archive' })
      .press('Enter');
    const card = page.locator('#' + id + '-v1');
    await expect(card).toContainText('Historical record');
    const response = await request.get('/api/presentations-en.json');
    expect(response.ok()).toBe(true);
    const book = await response.json();
    const summary = book.policies.find(
      (record: { id: string }) => record.id === id,
    );
    expect(summary).toMatchObject({
      review: 'editorial',
      versionId: id + '-v1',
    });
    await expect(card.getByRole('heading')).toHaveText(summary.title);
    await card
      .getByRole('link', { name: 'Read the full record in English' })
      .press('Enter');
    await expect(page.locator('[data-policy-version]')).toHaveAttribute(
      'data-policy-version',
      summary.versionId,
    );
    await expect(page.getByText('40 minutes', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('region', { name: 'Original sources' }),
    ).toContainText('Health', { ignoreCase: true });
    const spread = await page.evaluate(
      () => document.documentElement.scrollWidth,
    );
    expect(spread).toBeLessThanOrEqual(320);
  });

  test('reads a polling scenario, its sampling notes and the original question', async ({
    page,
  }) => {
    await page.goto('/en/polls/');
    const heading = page.getByRole('heading', {
      name: 'Polling surveys',
      level: 1,
    });
    expect((await heading.boundingBox())?.width).toBeGreaterThan(220);
    const elabe = page.locator('main a[href="/en/polls/elabe-2026-08-26/"]');
    await elabe.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Elabe',
    );
    const entry = page.locator('#elabe-2026-08-29-philippe');
    const panel = entry.locator(':scope > summary');
    if ((await entry.getAttribute('open')) === null) await panel.press('Enter');
    await expect(entry.getByRole('table')).toBeVisible();
    await entry
      .getByText('Method and original sources', { exact: true })
      .press('Enter');
    await expect(entry.getByText(/quota.*sex, age, occupation/i)).toBeVisible();
    await expect(
      entry.getByText(
        /if the first round of the presidential election took place next Sunday/i,
      ),
    ).toBeVisible();
    await entry.getByText('Original wording', { exact: true }).press('Enter');
    await expect(
      entry.locator('p[lang="fr"]').filter({ hasText: /Si le 1er tour/ }),
    ).toBeVisible();
    await expect(
      entry.getByRole('link', { name: 'Official notice, page 7' }),
    ).toHaveAttribute('href', /^https:\/\/.+#page=7$/);
  });

  test('follows a parliamentary dossier and the original roll call', async ({
    page,
  }) => {
    await page.goto('/en/');
    await page.locator('.site-directory summary').press('Enter');
    await page
      .locator('.site-directory')
      .getByRole('link', { name: 'Proposals and past votes' })
      .press('Enter');
    await page
      .getByRole('link', { name: 'Retirement age and contribution period' })
      .press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Retirement age and contribution period',
    );
    const ballot = page.locator('#roll-call-an14-647');
    await expect(ballot).toContainText('Broader text');
    await expect(ballot).toContainText('270');
    await expect(
      ballot.getByRole('link', { name: 'Official roll call' }),
    ).toHaveAttribute('href', /assemblee-nationale\.fr/);
    await expect(
      page.locator('link[rel="alternate"][hreflang="fr"]'),
    ).toHaveAttribute(
      'href',
      'https://polradar.fr/votes/dossiers/philippe-retraites/',
    );
  });

  test('paginates original sources and exposes dated collection state', async ({
    page,
  }) => {
    await page.goto('/en/sources/');
    await page.getByRole('link', { name: 'Next page' }).first().press('Enter');
    await expect(page).toHaveURL(/\/en\/sources\/page\/2\//);
    await expect(
      page
        .getByRole('navigation', { name: 'Results pages' })
        .first()
        .locator('[aria-current="page"]'),
    ).toHaveText('2');
    await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
      'href',
      'https://polradar.fr/sources/page/2/',
    );
    await page.goto('/en/updates/');
    await expect(
      page.getByRole('heading', { name: 'Eurostat series' }),
    ).toBeVisible();
    await expect(
      page.getByText('Last successful check', { exact: true }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Collection status (JSON)' }),
    ).toHaveAttribute('href', '/api/qualite-documentaire.json');
  });
});

test('English source search filters the full catalogue', async ({ page }) => {
  await page.goto('/en/sources/');
  const count = page.locator('#sources-list-count');
  const before = await count.textContent();
  await page
    .getByRole('searchbox', { name: 'Find a document, author or domain' })
    .fill('assemblee-nationale.fr');
  await expect(count).not.toHaveText(before ?? '');
  await expect(count).toHaveText(/\d+ results?/);
  await expect(page.locator('#sources-list article').first()).toContainText(
    'assemblee-nationale.fr',
  );
  await page
    .getByRole('searchbox', { name: 'Find a document, author or domain' })
    .fill('revoking French citizenship');
  await expect(
    page.getByRole('link', { name: /Civil Code Articles 25 and 25-1/ }),
  ).toHaveAttribute('href', /^https:\/\/www\.legifrance\.gouv\.fr\//);
});
