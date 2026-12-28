import { expect, test } from '@playwright/test';
import votes from '../../src/data/legislative-votes.json' with { type: 'json' };

test('English vote overview exposes the complete curated register without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 640 },
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/votes/');
    const dossiers = page.getByRole('navigation', {
      name: 'Choose a dossier',
    });
    await expect(
      dossiers.locator('a.subject-card[href^="/en/votes/"]'),
    ).toHaveCount(votes.cases.length);
    await expect(
      dossiers
        .locator('a[href="/en/votes/philippe-retraites/"]')
        .getByRole('img', {
          name: '568 voters',
        }),
    ).toBeVisible();
    const rollCalls = page.locator('.en-vote-entry');
    expect(
      await rollCalls.evaluateAll((entries) =>
        entries.map(({ id }) => id).sort(),
      ),
    ).toEqual(votes.ballots.map(({ id }) => id).sort());
    await expect(rollCalls.locator('summary strong[lang="en"]')).toHaveCount(
      votes.ballots.length,
    );
    const vote = page.locator('#an17-10400');
    await expect(vote.locator(':scope > summary')).toContainText(
      'Roll call 10400 · Adopted',
    );
    await vote.locator(':scope > summary').press('Enter');
    await expect(
      vote.getByRole('list', { name: 'Campaign proposals on this topic' }),
    ).toContainText(
      'The vote concerned changes to the repayment terms for existing green loans.',
    );
    await expect(
      vote.getByRole('link', { name: 'Official roll call' }),
    ).toHaveAttribute(
      'href',
      'https://www.assemblee-nationale.fr/dyn/17/scrutins/10400',
    );
    const archives = page.getByRole('navigation', {
      name: 'Parliamentary archives',
    });
    await expect(
      archives.getByRole('link', {
        name: 'National Assembly roll-call register',
      }),
    ).toHaveAttribute('href', '/en/votes/register/');
    await expect(
      archives.getByRole('link', {
        name: 'Senate and European Parliament roll calls',
      }),
    ).toHaveAttribute('href', '/en/votes/archives/');
    await expect(
      page.getByRole('link', { name: 'Senate texts and reports' }),
    ).toHaveAttribute('href', '/en/votes/senate-documents/');
    expect(
      await page.locator('html').evaluate((node) => node.scrollWidth),
    ).toBe(320);
  } finally {
    await context.close();
  }
});

test('English vote dossiers paginate, filter and open the translated dossier', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/en/votes/');
  const dossiers = page.getByRole('navigation', { name: 'Choose a dossier' });
  const cards = dossiers.locator('.subject-card:visible');
  const jump = dossiers.getByLabel('Jump to a dossier');
  const filter = dossiers.getByLabel('Filter by candidate');
  await expect(cards).toHaveCount(12);
  await expect(jump).toHaveCSS('appearance', 'none');
  await expect(jump).toHaveCSS(
    'background-image',
    /data:image\/svg\+xml.*fafafa/i,
  );
  await jump.focus();
  await page.keyboard.press('Tab');
  await expect(filter).toBeFocused();
  await dossiers.getByRole('link', { name: 'Next page' }).first().click();
  await expect(page).toHaveURL(/\?page=2$/);
  await filter.selectOption('philippe');
  await expect(cards).toHaveCount(
    votes.cases.filter(({ candidate }) => candidate === 'philippe').length,
  );
  await expect(cards.first()).toContainText('Édouard Philippe');
  await jump.selectOption('philippe-retraites');
  await expect(page).toHaveURL(/\/en\/votes\/philippe-retraites\/$/);
  await page.goto('/en/votes/#candidate-philippe');
  await expect(filter).toHaveValue('philippe');
});

test('English vote overview filters the selection and opens archived links directly', async ({
  page,
}) => {
  await page.goto('/en/votes/');
  await page
    .getByRole('searchbox', {
      name: 'Search documented roll calls by title or number',
    })
    .fill('10505');
  const motion = page.locator('#an17-10505');
  await expect(page.locator('.en-vote-entry:visible')).toHaveCount(1);
  await expect(motion.locator(':scope > summary')).toContainText(
    'Roll call 10505 · Rejected',
  );
  await motion.locator(':scope > summary').press('Enter');
  await expect(
    motion.getByText('Only votes in favour', { exact: false }),
  ).toBeVisible();
  await expect(
    motion
      .getByText('Majority required', { exact: true })
      .locator('..')
      .locator('dd'),
  ).toHaveText('288');
  await expect(
    motion.getByRole('link', {
      name: /final reading of the state budget bill/,
    }),
  ).toBeVisible();
  const chamber = page.getByLabel('Chamber', { exact: true });
  await chamber.selectOption('Senate');
  await expect(motion).toBeHidden();
  await expect(
    page.getByText('No results. Try clearing the filters.'),
  ).toBeVisible();

  await page.goto('/en/votes/#an15-389');
  const debate = page.locator('#an15-389[open]');
  await expect(debate).toBeVisible();
  await debate
    .getByText('Statements in the chamber', { exact: true })
    .press('Enter');
  await expect(
    debate.getByText('He calls for a public debate', { exact: false }),
  ).toBeVisible();
  await expect(
    debate.getByRole('link', {
      name: /Personal data protection, explanation of vote/,
    }),
  ).toHaveCount(2);
  await expect(
    debate.getByRole('link', { name: /Jean-Luc Mélenchon/ }),
  ).toHaveAttribute(
    'href',
    '/en/votes/melenchon-controle-cnil/#roll-call-an15-389',
  );
});

test('English archives translate the cited edition of a policy and a parliamentary vote', async ({
  page,
}) => {
  await page.goto('/en/questions/travail-formation-professionnelle/');
  const cited = page.locator('#attal-vingt-millions-salaries-ia-v2');
  const disclosure = cited
    .locator('xpath=ancestor::details[1]')
    .locator('summary')
    .first();
  if ((await disclosure.locator('..').getAttribute('open')) === null)
    await disclosure.press('Enter');
  await expect(cited.getByRole('heading', { level: 3 })).toHaveText(
    'Train 20 million employees to use AI by 2030',
  );
  await expect(cited.getByText('Earlier version')).toBeVisible();
  await expect(
    cited.getByRole('link', { name: 'Cited version (French)' }),
  ).toHaveAttribute(
    'href',
    '/mesures/attal-vingt-millions-salaries-ia/#version-2',
  );

  await page.goto('/en/votes/search/');
  await page
    .getByLabel('Topic or record ID')
    .fill('continuous access to drinking water');
  await page
    .getByRole('button', { name: 'Search', exact: true })
    .press('Enter');
  await expect(page.locator('[data-act-status]')).toContainText(/\d+ results?/);
  const title = page.getByText(
    'Draft resolution to guarantee continuous access to drinking water in France’s overseas territories',
    { exact: true },
  );
  await expect(title).toBeVisible();
  const vote = page.locator('.parl-card').filter({ has: title });
  await vote.getByText('Original French title', { exact: true }).press('Enter');
  await expect(vote.locator('details[open] [lang="fr"]')).toContainText(
    'accès continu à l’eau potable',
  );
});

test('English parliamentary search finds a pension reform vote and keeps the filters', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/votes/');
  await page
    .getByRole('link', { name: 'Search parliamentary records' })
    .click();
  await page.getByLabel('Topic or record ID').fill('pension reform');
  await page
    .getByRole('button', { name: 'Search', exact: true })
    .press('Enter');
  await expect(page.getByRole('status')).toContainText(/\d+ results?/);
  const records = page.locator('[data-act-list] article');
  await expect(records.first()).toBeVisible();
  await expect(
    records.first().getByRole('link', { name: 'Official record' }),
  ).toHaveAttribute('href', /^https:\/\//);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.reload();
  await expect(page.getByLabel('Topic or record ID')).toHaveValue(
    'pension reform',
  );
  await expect(page.getByRole('status')).toContainText(/\d+ results?/);
});

test('English registers keep pagination, reciprocal links and official records without JavaScript', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/votes/register/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'National Assembly roll-call register',
    );
    await page.getByRole('link', { name: 'Next page' }).click();
    await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
      'href',
      'https://polradar.fr/votes/registre/2/',
    );
    await page
      .getByRole('link', { name: 'Senate and European Parliament roll calls' })
      .click();
    await page.getByRole('link', { name: '21 October 2026' }).click();
    const vote = page.locator('#MTG-PL-2026-10-21-DEC-199339');
    await expect(vote.getByRole('heading', { level: 2 })).toHaveText(
      'A10-0260/2026 · Li Andersson · Amendments from the committee responsible · Separate votes · Amendment 17/3',
    );
    await vote
      .getByText('Original French title', { exact: true })
      .press('Enter');
    await expect(vote.locator('details[open] [lang="fr"]')).toContainText(
      'votes séparés - Am 17/3',
    );
    const archived = await page.request.get(
      '/api/parlement/archives/europe-2026-10-21.json',
    );
    const rollCall = (await archived.json()).scrutins.find(
      (row: { id: string }) => row.id === 'MTG-PL-2026-10-21-DEC-199339',
    );
    await expect(vote.getByRole('heading', { level: 2 })).toHaveText(
      rollCall.objetEn,
    );
    await expect(
      page
        .locator('.parl-card')
        .first()
        .getByRole('link', { name: 'Item in the minutes' }),
    ).toHaveAttribute(
      'href',
      'https://data.europarl.europa.eu/eli/dl/doc/PV-10-2026-10-21-RCV-ITM-136',
    );
    await page.goto('/en/votes/senate-documents/propositions-de-loi/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Members’ bills',
    );
    await expect(
      page.locator('.parl-card h2[lang="en"]').first(),
    ).toBeVisible();
    await page
      .getByText('Original French title', { exact: true })
      .first()
      .click();
    await expect(
      page.locator('.parl-card details[open] [lang="fr"]').first(),
    ).toBeVisible();
  } finally {
    await context.close();
  }
});

test('French and English archives share card layouts, totals and official sources', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 640 },
  });
  try {
    const french = await context.newPage();
    const english = await context.newPage();
    const routes = [
      ['/votes/registre/2/', '/en/votes/register/2/', '.parl-card'],
      [
        '/votes/archives/senat-2023/',
        '/en/votes/archives/senat-2023/',
        '#senat-2023-205',
      ],
      [
        '/votes/archives/europe-2026-10-21/',
        '/en/votes/archives/europe-2026-10-21/',
        '.parl-card',
      ],
      [
        '/votes/textes-senat/propositions-de-loi/',
        '/en/votes/senate-documents/propositions-de-loi/',
        '.parl-card',
      ],
    ];
    for (const [fr, en, selector] of routes) {
      await Promise.all([french.goto(fr), english.goto(en)]);
      const first = french.locator(selector).first();
      const second = english.locator(selector).first();
      const structure = (card: typeof first) =>
        card.evaluate((node) =>
          Array.from(
            node.children,
            (child) => child.tagName + '.' + child.className,
          ),
        );
      expect(await structure(second)).toEqual(await structure(first));
      const official = (card: typeof first) =>
        card
          .locator('a.parl-source[href^="https://"]')
          .evaluateAll((links) =>
            links.map((link) => link.getAttribute('href')),
          );
      expect(await official(second)).toEqual(await official(first));
      const totals = (card: typeof first) =>
        card
          .locator('.parl-result')
          .evaluateAll((rows) =>
            rows.map((row) => row.textContent?.match(/\d+/g)),
          );
      expect(await totals(second)).toEqual(await totals(first));
      await first.getByText('Titre en anglais', { exact: true }).press('Enter');
      await expect(
        first.locator('.parl-original[open] [lang="en"]'),
      ).toHaveText(await second.locator('h2').innerText());
      expect(
        await english.locator('html').evaluate((node) => node.scrollWidth),
      ).toBe(320);
    }

    await english.goto('/en/votes/archives/senat-2023/#senat-2023-205');
    const vote = english.locator('#senat-2023-205');
    const clarifications = vote.locator(
      'details:not(.parl-original) > summary',
    );
    await expect(clarifications).toContainText('Voting clarifications');
    await clarifications.press('Enter');
    await expect(vote.locator('details[open] span[lang="en"]')).toHaveText(
      'At the sitting on Thursday, 30 May 2024, Clément Pernot said they had intended to vote in favour.',
    );
    await expect(
      vote.getByRole('link', { name: 'Record of the sitting' }),
    ).toHaveAttribute(
      'href',
      'https://www.senat.fr/cra/s20240530/s20240530_mono.html#par_9',
    );
  } finally {
    await context.close();
  }
});

test('An archived English Radar edition preserves the French source and checksum', async ({
  page,
}) => {
  await page.goto('/en/radar/editions/');
  const first = page.locator('[data-archive-at] a').first();
  if ((await first.count()) === 0) {
    await expect(
      page.getByText('No earlier Radar edition has been verified', {
        exact: false,
      }),
    ).toBeVisible();
    return;
  }
  await first.click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Data through',
  );
  const french = await page
    .locator('head link[hreflang="fr"]')
    .getAttribute('href');
  expect(french).toMatch(
    /^https:\/\/polradar\.fr\/radar\/editions\/[a-f0-9]{40}\/$/,
  );
  const source = await page
    .getByRole('link', { name: 'Download the data for this edition (JSON)' })
    .getAttribute('href');
  await page.getByText('Citation and data integrity', { exact: true }).click();
  const sha = await page.locator('.radar-citation code').textContent();
  expect(sha).toMatch(/^[a-f0-9]{64}$/);
  await page.goto(new URL(french!).pathname);
  await expect(
    page.getByRole('link', { name: 'Données de cette révision (JSON)' }),
  ).toHaveAttribute('href', source!);
  await page.getByText('Référence et intégrité', { exact: true }).click();
  await expect(page.locator('.radar-citation code')).toHaveText(sha!);
});

test('Historical polling links show the exact fieldwork and reports in English', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/radar/poll-history/');
  await page.locator('.radar-document-list a').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Polling history',
  );
  const scenario = page.getByLabel('Scenario tested');
  await expect(scenario).toBeEnabled();
  await expect(page.locator('[data-selected]')).toHaveCount(1);
  await expect(
    page
      .locator('[data-selected]')
      .getByRole('link', { name: /Results, page/ })
      .first(),
  ).toHaveAttribute('href', /^https:\/\//);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto('/en/radar/surveys/');
  await page.locator('.radar-document-list a').first().click();
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    /^https:\/\/polradar\.fr\/radar\/enquetes\//,
  );
  await expect(
    page.getByRole('link', { name: 'Results and sources (JSON)' }),
  ).toHaveAttribute('href', '/api/radar/v1.json');
});

test('English notice and daily edition archives reuse the source records and page boundaries', async ({
  page,
}) => {
  await page.goto('/en/polls/notices/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Polling Commission notices',
  );
  await expect(page.locator('.notices article h2 a').first()).toHaveAttribute(
    'href',
    /^https:\/\/www\.commission-des-sondages\.fr\//,
  );
  await page.getByRole('link', { name: 'Next page' }).click();
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/sondages/notices/page/2/',
  );
  await page.goto('/en/briefs/');
  await page
    .getByRole('navigation', { name: 'Daily editions' })
    .getByRole('link')
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(
    'Campaign briefing for',
  );
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    /^https:\/\/polradar\.fr\/breves\/edition\//,
  );
  await page.goto('/en/briefs/page/2/');
  await expect(page.locator('head link[hreflang="fr"]')).toHaveAttribute(
    'href',
    'https://polradar.fr/breves/page/2/',
  );
});

test('English parliamentary search indexes a reviewed Senate title', async ({
  page,
}) => {
  await page.goto('/en/votes/search/');
  await page.getByLabel('Topic or record ID').fill('all forms of antisemitism');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(
    page.getByText(
      'Resolution under Article 34-1 on combating all forms of antisemitism',
      { exact: true },
    ),
  ).toBeVisible();
});

test('Other campaign surveys include the translated question and its original wording', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
  });
  try {
    const page = await context.newPage();
    await page.goto('/en/polls/other-studies/#notice-2456');
    const study = page.locator('#notice-2456');
    await study
      .getByText('Reported interest in the presidential election', {
        exact: true,
      })
      .press('Enter');
    await expect(
      study.getByText(
        'Are respondents interested in the presidential election announced for April and May 2027?',
        { exact: true },
      ),
    ).toBeVisible();
    await study
      .getByText('Original French wording', { exact: true })
      .first()
      .press('Enter');
    await expect(
      study.locator('.study-wording[open] [lang="fr"]'),
    ).toContainText('pour avril et mai 2027');
    await expect(
      study.getByRole('link', { name: /Results, p\./ }).first(),
    ).toHaveAttribute('href', /^https:\/\/[^#]+#page=\d+$/);
  } finally {
    await context.close();
  }
});
