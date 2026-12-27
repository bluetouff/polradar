import { expect, test } from '@playwright/test';

test.describe('English documentary publications', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 740 } });

  test('campaign briefs preserve the sources and language switch', async ({
    page,
    request,
  }) => {
    await page.goto('/en/');
    const briefs = page.getByRole('link', { name: 'All briefs' });
    await briefs.focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Campaign briefs', level: 1 }),
    ).toBeVisible();
    const report = page.getByRole('link', {
      name: /Roussel and Philippe outline their housing plans at the FNAIM congress/,
    });
    const visited = new Set<string>();
    while (!(await report.count())) {
      expect(visited.has(page.url())).toBe(false);
      visited.add(page.url());
      const next = page.getByRole('link', { name: 'Next page', exact: true });
      await expect(next).toBeVisible();
      await next.click();
    }
    const alt =
      'Two microphones and building plans in front of a block of flats.';
    const thumbnail = report.getByRole('img', { name: alt });
    await expect(thumbnail).toBeVisible();
    await thumbnail.evaluate((image: HTMLImageElement) => image.decode());
    await report.click();
    await expect(
      page.getByText('400,000 homes a year', { exact: true }),
    ).toBeVisible();
    const illustration = page.getByRole('img', { name: alt });
    await illustration.evaluate((image: HTMLImageElement) => image.decode());
    await expect(illustration).toBeVisible();
    const recording = page.getByRole('link', {
      name: 'Watch the BFM Business recording',
    });
    await expect(recording).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=IbGpIqlMfh0',
    );
    await expect(
      page.locator('link[rel="alternate"][hreflang="fr"]'),
    ).toHaveAttribute(
      'href',
      'https://polradar.fr/breves/fnaim-logement-8-decembre/',
    );
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);

    const publication = await (
      await request.get('/api/presentations-en.json')
    ).json();
    const item = publication.briefs.find(
      ({ id }: { id: string }) => id === 'fnaim-logement-8-decembre',
    );
    expect(item).toMatchObject({
      coverage: 'full',
      originalUrl: '/breves/fnaim-logement-8-decembre/',
      url: '/en/briefs/fnaim-logement-8-decembre/',
    });
    expect(
      item.sources.some(
        ({ url }: { url: string }) =>
          url === 'https://www.youtube.com/watch?v=IbGpIqlMfh0',
      ),
    ).toBe(true);
    await page.getByRole('link', { name: 'Original brief (French)' }).click();
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr' + item.url);
  });

  test('full briefs keep editorial notes and distinguish announcement dates', async ({
    page,
    request,
  }) => {
    const publication = await (
      await request.get('/api/presentations-en.json')
    ).json();
    const estimate = publication.briefs.find(
      ({ id }: { id: string }) =>
        id === 'bnp-paribas-programmes-budget-retraites',
    );
    expect(estimate).toMatchObject({
      coverage: 'full',
      milestones: [
        { period: 'Debt in 2032 · 124.5% of GDP' },
        { period: 'Debt in 2032 · 126.5% of GDP' },
      ],
    });
    await page.goto(estimate.url);
    for (const { period, fact } of estimate.milestones) {
      await expect(page.getByText(period, { exact: true })).toBeVisible();
      await expect(page.getByText(fact, { exact: true })).toBeVisible();
    }
    await expect(
      page.getByText(/Both debt ratios are model estimates/),
    ).toBeVisible();

    await page.goto('/breves/');
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute('href', 'https://polradar.fr/en/briefs/');
    const announcement = publication.briefs.find(
      ({ id }: { id: string }) => id === 'veille-68d621ae05cf26a59faa',
    );
    expect(announcement).toMatchObject({
      coverage: 'full',
      published: '2026-12-03',
      documentDate: '2026-12-03',
      eventDate: '2026-12-17',
    });
    await page.goto(announcement.url);
    await expect(page.locator('.en-brief-body time')).toHaveText([
      '3 December 2026',
      '17 December 2026',
    ]);
    await expect(
      page.getByRole('img', { name: announcement.illustration.alt }),
    ).toBeVisible();
    await expect(page.locator('a[rel="license"]')).toHaveCount(0);
    await expect(
      page.getByRole('link', { name: 'Original brief (French)' }),
    ).toHaveAttribute('href', announcement.originalUrl);
  });

  test('programme timelines preserve the edition and can be downloaded', async ({
    page,
    request,
  }) => {
    await page.goto('/en/evolution/');
    await page
      .getByRole('link', { name: 'Browse programme timelines' })
      .click();
    const row = page.locator('#melenchon-smic');
    await expect(
      row.getByRole('heading', { name: 'Monthly take-home minimum wage' }),
    ).toBeVisible();
    await expect(
      row.getByText(
        'Raise the statutory minimum wage to €1,400 a month after deductions.',
      ),
    ).toBeVisible();
    await expect(row.getByText('Campaign edition 2022')).toBeVisible();
    await expect(
      row.getByRole('link', { name: 'Full chronology (French)' }),
    ).toHaveAttribute('href', '/evolution/#dossier=melenchon-smic');
    const csv = await (
      await request.get('/en/evolution/programme-csv.txt')
    ).text();
    expect(csv).toContain('melenchon-smic-2022');
    expect(csv).toContain(
      'Raise the statutory minimum wage to €1,400 a month after deductions.',
    );
    expect(csv).toContain(
      'https://www.cnccep.fr/pdfs/Candidat-08-Jean-Luc-Melenchon-Declaration-accessible.pdf',
    );
  });
});
