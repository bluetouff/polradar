import { expect, test } from '@playwright/test';

const id = 'logement-regulation-loyers';
const title = 'Should rents be capped, and under what conditions?';

test.describe('English issue dossiers', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 740 } });

  test('browse at 320 pixels, read the cited version, switch languages and check the export', async ({
    page,
    request,
  }) => {
    await page.goto('/en/');
    const explore = page.locator('header details > summary');
    await explore.focus();
    await explore.press('Enter');
    const issues = page
      .getByRole('navigation', { name: 'Sections and tools' })
      .getByRole('link', { name: 'Issues' });
    await issues.focus();
    await expect(issues).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Policy questions' }),
    ).toBeVisible();
    await page.getByRole('link', { name: /^Housing/ }).click();
    await page.getByRole('link', { name: title }).click();
    await expect(
      page.getByRole('heading', { level: 1, name: title }),
    ).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.locator('header details > summary').click();
    await expect(
      page
        .getByRole('navigation', { name: 'Sections and tools' })
        .getByRole('link', { name: 'Issues' }),
    ).toHaveAttribute('aria-current', 'location');
    await page.locator('header details > summary').click();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);

    const profiles = page.getByRole('region', { name: 'Documented positions' });
    const first = profiles
      .locator('.en-question-profiles > details > summary')
      .first();
    await first.focus();
    await expect(first).toBeFocused();
    await first.press('Enter');
    await expect(first.locator('..')).not.toHaveAttribute('open', '');
    await first.press('Enter');
    const record = profiles
      .getByRole('link', { name: 'Cited version (French)' })
      .first();
    await expect(record).toHaveAttribute(
      'href',
      /^\/mesures\/[a-z\d-]+\/#version-\d+$/,
    );
    await expect(
      profiles.getByText('Direct answer', { exact: true }).first(),
    ).toBeVisible();

    const exported = await (
      await request.get('/api/presentations-en.json')
    ).json();
    const original = await (await request.get('/api/dossiers.json')).json();
    const q = exported.questions.find((item: { id: string }) => item.id === id);
    const fr = original.questions.find(
      (item: { id: string }) => item.id === id,
    );
    expect(q).toMatchObject({
      title,
      url: '/en/questions/' + id + '/',
      originalUrl: '/questions/' + id + '/',
      review: 'editorial',
      coverage: {
        documented: fr.positions.filter(
          (row: { positions: unknown[] }) => row.positions.length,
        ).length,
        tracked: fr.positions.length,
      },
    });
    await expect(page.locator('[data-en-question-coverage]')).toHaveText(
      q.coverage.documented +
        ' of ' +
        q.coverage.tracked +
        ' tracked profiles have a sourced answer.',
    );
    await expect(
      page.locator('link[rel="alternate"][hreflang="fr"]'),
    ).toHaveAttribute('href', 'https://polradar.fr' + q.originalUrl);
    await page.getByRole('link', { name: 'Full dossier (French)' }).click();
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr' + q.url);
  });
});

test('the exported proposal address lands on the translated version', async ({
  page,
  request,
}) => {
  const exportResponse = await request.get('/api/presentations-en.json');
  const data = await exportResponse.json();
  const proposal = data.policies.find(
    (item: { versionId: string }) => item.versionId === 'attal-retraites-1-v2',
  );
  expect(proposal.url).toMatch(
    /^\/en\/candidates\/attal\/policies\/pensions\/#attal-retraites-1-v2$/,
  );
  await page.goto(proposal.url);
  const target = page.locator('#attal-retraites-1-v2');
  await expect(target.getByRole('heading')).toHaveText(proposal.title);
  await expect(
    target.getByRole('link', { name: 'Full record (French)' }),
  ).toHaveAttribute('href', '/mesures/attal-retraites-1/#version-2');
});

test('refines the English issues index and restores its filters through the URL', async ({
  page,
}) => {
  await page.goto('/en/issues/');
  const filters = page.getByRole('search');
  await filters.getByRole('searchbox').fill('rents capped');
  await filters
    .getByRole('combobox', { name: 'Topic', exact: true })
    .selectOption('logement');
  await expect(page.getByRole('status')).toHaveText('1 question');
  const topic = page.locator('[data-issue-topic="logement"]');
  await expect(topic.getByRole('link', { name: title })).toBeVisible();
  await page.reload();
  await expect(filters.getByRole('searchbox')).toHaveValue('rents capped');
  await expect(topic.getByRole('link', { name: title })).toBeVisible();
});
