import { expect, test } from '@playwright/test';

const pension =
  'What retirement age do Marine Le Pen and Gabriel Attal propose?';
const broad = 'What do candidates propose on nuclear policy?';
const power = 'What are the proposals on nuclear power?';
const revision = 'a'.repeat(40);

test('the English search uses POST, offers keyboard clarification and escapes original text', async ({
  page,
}) => {
  const submitted: string[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    const request = route.request();
    expect(request.method()).toBe('POST');
    expect(new URL(request.url()).search).toBe('');
    const body = request.postDataJSON();
    expect(body.language).toBe('en');
    submitted.push(body.question);
    const general = body.question === broad;
    await route.fulfill({
      json: {
        revisionDuSite: revision,
        corpusVerifieLe: '2026-12-09',
        donnees: {
          etat: general ? 'partiel' : 'documente',
          couverture: { total: general ? 98 : 1 },
          presentation: {
            language: 'en',
            title: general
              ? 'Proposals on nuclear policy'
              : 'Documented proposals',
            guidance: general
              ? 'Choose the subject you want to explore.'
              : 'Check the original sources.',
            clarifications: general
              ? [
                  {
                    label: 'Nuclear power',
                    url: '/en/search/#q-local=' + encodeURIComponent(power),
                  },
                  { label: 'Invalid address', url: 'javascript:alert(1)' },
                ]
              : undefined,
          },
          resultats: general
            ? []
            : [
                {
                  id: 'example',
                  titre: '<img src=x onerror=alert(1)>',
                  resume: 'Evidence as documented',
                  statut: 'orientation',
                  statutCandidatureActuel: 'Candidature retirée',
                  dateRetrait: '2026-12-03',
                  sourceStatut: 'https://www.youtube.com/watch?v=example',
                  url: '/mesures/example/#version-1',
                  sources: [
                    {
                      document: 'Original source',
                      url: 'https://example.org/#page=2',
                      passage: 'p. 2',
                    },
                  ],
                  chiffres: [],
                },
              ],
        },
      },
    });
  });
  await page.goto('/en/search/');
  await expect(page.locator('.language-switch')).toHaveAttribute(
    'href',
    '/recherche/',
  );
  await expect(
    page.locator('link[rel="alternate"][hreflang="fr"]'),
  ).toHaveCount(0);
  const question = page.getByRole('textbox', {
    name: 'Question or search terms',
  });
  await question.fill(broad);
  await question.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Proposals on nuclear policy' }),
  ).toBeFocused();
  await expect(page.getByRole('link', { name: 'Invalid address' })).toHaveCount(
    0,
  );
  const choice = page.getByRole('link', { name: 'Nuclear power', exact: true });
  await choice.focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Documented proposals' }),
  ).toBeFocused();
  await expect(page.getByText('Candidacy withdrawn')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: '<img src=x onerror=alert(1)>' }),
  ).toHaveAttribute('lang', 'fr');
  await expect(page.locator('main img')).toHaveCount(0);
  await expect.poll(() => submitted).toEqual([broad, power]);
  expect(new URL(page.url()).search).toBe('');
});

test('a pinned English answer identifies an edition change and can retry against the current edition', async ({
  page,
}) => {
  const revisions: (string | undefined)[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    const { expectedRevision } = route.request().postDataJSON();
    revisions.push(expectedRevision);
    if (expectedRevision) return route.fulfill({ status: 409, json: {} });
    return route.fulfill({
      json: {
        revisionDuSite: revision,
        donnees: {
          etat: 'sans-resultat',
          presentation: { language: 'en', title: 'Document search' },
          resultats: [],
        },
      },
    });
  });
  await page.goto(
    '/en/search/#' + new URLSearchParams({ 'q-local': pension, revision }),
  );
  await expect(
    page.getByRole('heading', { name: 'Edition changed' }),
  ).toBeFocused();
  await page
    .getByRole('button', { name: 'Search the current edition' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Document search' }),
  ).toBeFocused();
  expect(revisions).toEqual([revision, undefined]);

  await page.goto('/en/compare/retirement-age/#revision=' + revision);
  await expect(
    page.getByText('This link names an earlier or different edition.'),
  ).toBeVisible();
});

for (const viewport of [
  { width: 320, height: 640 },
  { width: 1440, height: 900 },
]) {
  test.describe('documentary evidence at width ' + viewport.width, () => {
    test.use({ viewport, javaScriptEnabled: false });

    test('pension comparison and evolutions are legible, sourced and usable with no scripts', async ({
      page,
    }) => {
      await page.goto('/en/compare/retirement-age/');
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(
        page.getByRole('heading', { name: 'Five pension criteria' }),
      ).toBeVisible();
      await expect(
        page.getByText('The campaign document gives no minimum number', {
          exact: false,
        }),
      ).toBeVisible();
      await expect(
        page.getByText('The written plan retains automatic access', {
          exact: false,
        }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Cited version (French)' }).first(),
      ).toHaveAttribute(
        'href',
        '/mesures/lepen-retraites-age-carriere/#version-2',
      );
      await page.locator('main summary').first().focus();
      await page.keyboard.press('Enter');
      await expect(
        page.locator('main details[open] [lang="fr"]').first(),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(viewport.width);

      const law = page.getByRole('table', { name: /General pension scheme/ });
      await expect(law.getByRole('row', { name: /1969 and later/ })).toHaveText(
        /64 years.*172/,
      );
      await expect(
        law.getByRole('row', { name: /January 1963 to March 1965/ }),
      ).toHaveText(/62 years and 9 months.*170/);
      const legal = page.getByText('Legal references and exceptions');
      await legal.press('Enter');
      await expect(legal).toBeFocused();
      const reference = page.getByRole('link', {
        name: /Social Security Code · Articles L\. 161-17-2 and L\. 161-17-3/,
      });
      await expect(reference).toBeVisible();
      await expect(reference).toHaveAttribute('lang', 'en');
      await expect(reference).toHaveAttribute('hreflang', 'fr');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(viewport.width);

      await page.goto('/en/evolution/');
      await expect(
        page.getByRole('heading', {
          name: 'Comparisons with an unresolved date',
        }),
      ).toBeVisible();
      const medicalAid = page.locator('#aide-medicale-2026-10-16');
      await expect(
        medicalAid
          .getByText('The committee rejected the amendment.', { exact: false })
          .first(),
      ).toBeVisible();
      const wage = page.locator('#melenchon-smic-2022-2027');
      await expect(wage.getByText('Accessed 18 November 2026')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(viewport.width);
    });
  });
}

test('the English export uses the same figures and passages as the canonical indicators', async ({
  request,
}) => {
  const canonical = await (
    await request.get('/api/indicateurs-documentaires.json')
  ).json();
  const en = await (await request.get('/api/presentations-en.json')).json();
  const marker = await (await request.get('/build.json')).json();
  expect(en.version).toBe(1);
  expect(en.language).toBe('en');
  expect(en.sourceCommit).toBe(marker.sourceCommit);
  expect(en.sourceCommit).toBe(canonical.sourceCommit);
  for (const indicator of en.retirement) {
    const original = canonical.items.find(
      (item: { id: string }) => item.id === indicator.id,
    );
    expect(indicator.numerator).toBe(original.numerator);
    expect(indicator.denominator).toBe(original.denominator);
    expect(indicator.versionId).toBe(original.references.version);
    expect(
      indicator.conditions.map(
        (condition: { id: string; sources: unknown }) => [
          condition.id,
          condition.sources,
        ],
      ),
    ).toEqual(
      original.repers.map((condition: { id: string; sources: unknown }) => [
        condition.id,
        condition.sources,
      ]),
    );
  }
  expect(en.evolution.categories).toEqual(
    canonical.items.find((item: { id: string }) => item.id === en.evolution.id)
      .categories,
  );
  const law = await (await request.get('/api/documentation/droit.json')).json();
  const originalLaw = law.items.find(
    (item: { id: string }) => item.id === 'retraite-regime-general',
  );
  expect(en.retirementLaw.effectiveFrom).toBe(originalLaw.effectiveFrom);
  expect(en.retirementLaw.sources.map((s: { url: string }) => s.url)).toEqual(
    originalLaw.sources.map((s: { url: string }) => s.url),
  );
  expect(
    en.retirementLaw.sources.map((s: { label: string }) => s.label),
  ).toEqual([
    expect.stringContaining('Articles L. 161-17-2 and L. 161-17-3'),
    expect.stringContaining('Article L. 351-8, 1°'),
    expect.stringContaining('Retirement age and qualifying periods'),
  ]);
  expect(en.retirementLaw.automaticAgeMonths).toBe(
    originalLaw.automaticAgeMonths,
  );
  expect(
    en.retirementLaw.cohorts.map(
      ({
        id,
        ageMonths,
        quarters,
      }: {
        id: string;
        ageMonths: number;
        quarters: number;
      }) => [id, ageMonths, quarters],
    ),
  ).toEqual(
    originalLaw.cohorts.map(
      ({
        id,
        ageMonths,
        quarters,
      }: {
        id: string;
        ageMonths: number;
        quarters: number;
      }) => [id, ageMonths, quarters],
    ),
  );
  const csv = await (
    await request.get('/en/compare/retirement-age-csv.txt')
  ).text();
  expect(csv).toMatch(/^\uFEFF?"edition","indicator_id","measure_version",/);
  expect(csv).toContain(en.sourceCommit);
  expect(csv).toContain('lepen-retraites-age-carriere-v2');
  expect(csv).toContain('attal-index-retraite-duree-cotisation');
  const evolution = await (await request.get('/en/evolution-csv.txt')).text();
  expect(evolution).toContain('melenchon-smic-2022-2027');
  expect(evolution).toContain('consultation');
});

test('an English response opens the individual record of the cited version', async ({
  page,
  request,
}) => {
  const exportResult = await request.get('/api/presentations-en.json');
  const catalogue = await exportResult.json();
  const id = 'lisnard-age-legal-retraite-65-ans';
  const policy = catalogue.policies.find(
    (entry: { id: string }) => entry.id === id,
  );
  expect(policy.review).toBe('editorial');
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        revisionDuSite: catalogue.sourceCommit,
        donnees: {
          etat: 'documente',
          presentation: {
            language: 'en',
            title: 'Pension proposals',
            items: [policy],
          },
          resultats: [
            {
              id,
              versionId: policy.versionId,
              statut: 'parti',
              url:
                '/mesures/' +
                id +
                '/#version-' +
                policy.versionId.split('-v').at(-1),
            },
          ],
        },
      },
    }),
  );
  await page.goto('/en/ask/#q-local=Pension+reform');
  const displayed = page.getByRole('link', {
    name: 'Open the English proposal',
  });
  await expect(displayed).toHaveAttribute('href', policy.detailUrl);
  await displayed.click();
  await expect(page.locator('[data-policy-version]')).toHaveAttribute(
    'data-policy-version',
    policy.versionId,
  );
});

test('an English brief links to the translation and its French original', async ({
  page,
  request,
}) => {
  const catalogue = await (
    await request.get('/api/presentations-en.json')
  ).json();
  const brief = catalogue.briefs.find(
    (entry: { coverage: string }) => entry.coverage === 'full',
  );
  const id = 'breve-' + brief.id;
  await page.route('**/api/v1/reponse', (route) =>
    route.fulfill({
      json: {
        revisionDuSite: catalogue.sourceCommit,
        donnees: {
          etat: 'documente',
          presentation: {
            language: 'en',
            title: 'Document search',
            items: [
              {
                id,
                title: brief.title,
                summary: brief.description,
                url: 'https://polradar.fr' + brief.url,
                review: 'editorial',
              },
            ],
          },
          resultats: [{ id, url: brief.originalUrl }],
        },
      },
    }),
  );
  await page.goto('/en/search/#q-local=Campaign+news&mode=recherche');
  const card = page.locator('article.en-answer-document');
  await expect(card.locator('h3')).toHaveText(brief.title);
  await expect(
    card.getByRole('link', { name: 'Open record (French)' }),
  ).toHaveAttribute('href', brief.originalUrl);
  const link = card.getByRole('link', { name: 'Open the English brief' });
  await expect(link).toHaveAttribute('href', brief.url);
  await link.focus();
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('h1')).toHaveText(brief.title);
});

test('the English Studio aligns revision, time window, evidence and links', async ({
  request,
}) => {
  const revision = (await (await request.get('/build.json')).json())
    .sourceCommit;
  const csv = await (
    await request.get('/en/studio/assets/evolution-ce-qui-a-change-csv.txt')
  ).text();
  const [header, ...rows] = csv
    .trim()
    .split(/\r?\n/)
    .map((line) => line.slice(1, -1).split('","'));
  expect(header.slice(0, 5)).toEqual([
    'Revision',
    'Method version',
    'Reviewed',
    'Window start (inclusive)',
    'Window end (exclusive)',
  ]);
  expect(header.slice(-3)).toEqual([
    'Earlier source',
    'Later source',
    'Polradar record',
  ]);
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) {
    expect(row).toHaveLength(header.length);
    expect(row[0]).toBe(revision);
    for (const date of row.slice(2, 5))
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const source of row.slice(-3)) expect(source).toMatch(/^https:\/\//);
  }
});
