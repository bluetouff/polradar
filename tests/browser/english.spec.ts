import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import candidates from '../../src/data/candidates.json' with { type: 'json' };
import polls from '../../src/data/polls.json' with { type: 'json' };
import sources from '../../src/data/sources.json' with { type: 'json' };

async function fits(page: Page) {
  await page.waitForLoadState();
  await page.evaluate(() => document.fonts.ready);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const viewport of [
  { width: 320, height: 568 },
  { width: 1440, height: 900 },
]) {
  const narrow = viewport.width === 320;
  test.describe(
    'English edition at ' + viewport.width + ' × ' + viewport.height,
    () => {
      test.use({ viewport });

      test('home, candidate directory and candidate dossier retain their languages and sources', async ({
        page,
      }) => {
        await page.goto('/en/');
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
        await expect(
          page.locator('link[rel="alternate"][hreflang="fr"]'),
        ).toHaveAttribute('href', 'https://polradar.fr/');
        const nav = page.getByRole('navigation', { name: 'Main navigation' });
        await expect(nav.getByRole('link', { name: 'Radar' })).toBeInViewport();
        const explore = page.locator('header details > summary');
        await explore.focus();
        await expect(explore).toBeFocused();
        await explore.press('Enter');
        const directory = page.getByRole('navigation', {
          name: 'Sections and tools',
        });
        await expect(
          directory.getByRole('link', { name: 'Studio' }),
        ).toBeVisible();
        await fits(page);
        await directory.getByRole('link', { name: 'Candidates' }).click();
        await expect(page.locator('[data-candidate-name]')).toHaveCount(
          candidates.length,
        );
        await page.getByRole('searchbox').fill('melenchon');
        await expect(page.getByRole('status')).toHaveText('1 profile');
        await fits(page);
        await page.getByRole('link', { name: /Jean-Luc Mélenchon/ }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(
          'Jean-Luc Mélenchon',
        );
        await expect(
          page.getByText('Jean-Luc Mélenchon represented Essonne', {
            exact: false,
          }),
        ).toBeVisible();
        await expect(
          page.locator('link[rel="alternate"][hreflang="fr"]'),
        ).toHaveAttribute('href', 'https://polradar.fr/candidats/melenchon/');
        await expect(
          page
            .getByRole('heading', { name: 'Background', exact: true })
            .locator('..')
            .locator('a[href^="https://"]')
            .first(),
        ).toHaveAttribute('href', /senat\.fr/);
        await expect(
          page.locator('main').getByRole('link', { name: 'Compare policies' }),
        ).toHaveAttribute('href', /left=melenchon/);
        await fits(page);
      });

      test('filters the candidate registry and opens the relevant policy section by keyboard', async ({
        page,
      }) => {
        await page.goto('/en/candidates/');
        const registry = page.locator('[data-candidate-controls]');
        await registry.getByRole('searchbox').fill('melenchon');
        await registry
          .getByLabel('Candidacy status')
          .selectOption({ label: 'Declared candidacy' });
        await registry
          .getByLabel('Show records by topic')
          .selectOption('logement');
        await expect(registry.getByRole('status')).toHaveText(
          '1 profile · 1 with records on this topic',
        );
        const profile = page
          .locator('.candidate-gallery')
          .getByRole('link', { name: /Jean-Luc Mélenchon/ });
        await expect(profile).toHaveAttribute(
          'href',
          '/en/candidates/melenchon/#theme-logement',
        );
        await page.reload();
        await expect(registry.getByLabel('Show records by topic')).toHaveValue(
          'logement',
        );
        await profile.focus();
        await profile.press('Enter');
        await expect(page.locator('#theme-logement > details')).toHaveAttribute(
          'open',
          '',
        );
        await fits(page);
      });

      test('the comparison loads a selected topic and shows both candidates at the appropriate width', async ({
        page,
      }) => {
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        await page.goto('/en/compare/');
        await page
          .getByRole('combobox', { name: 'Topic', exact: true })
          .selectOption('immigration');
        await page
          .getByRole('combobox', { name: 'Candidate 1', exact: true })
          .selectOption('melenchon');
        await page
          .getByRole('combobox', { name: 'Candidate 2', exact: true })
          .selectOption('attal');
        await page
          .getByRole('button', { name: 'Compare', exact: true })
          .click();
        await expect(
          page.getByRole('heading', { name: 'Immigration', exact: true }),
        ).toBeVisible();
        await expect(page).toHaveURL(
          /#comparaison\?theme=immigration&c=melenchon%2Cattal$/,
        );
        await expect(
          page.getByRole('heading', {
            name: 'Give undocumented workers, students and parents of schoolchildren legal status',
          }),
        ).toBeVisible();

        const second = page.getByRole('heading', {
          name: 'Introduce a points system for labour migration',
        });
        if (narrow) {
          const tabs = page.getByRole('tablist');
          await expect(tabs).toBeVisible();
          await expect(second).toBeHidden();
          await tabs.getByRole('tab', { name: 'Gabriel Attal' }).click();
          await expect(second).toBeVisible();
          await page.keyboard.press('Home');
          await expect(
            tabs.getByRole('tab', { name: 'Jean-Luc Mélenchon' }),
          ).toBeFocused();
          await expect(second).toBeHidden();
          await tabs.getByRole('tab', { name: 'Gabriel Attal' }).click();
        } else {
          await expect(page.getByRole('tablist')).toBeHidden();
          await expect(second).toBeVisible();
          const panels = page.locator('[data-compare-panel]');
          const first = (await panels.first().boundingBox())!;
          const last = (await panels.last().boundingBox())!;
          expect(last.x).toBeGreaterThan(first.x);
          expect(last.y).toBe(first.y);
        }
        const policy = page
          .locator('[data-compare-panel]')
          .last()
          .locator('article')
          .first();
        await policy.getByText('Original sources', { exact: true }).click();
        await expect(policy.locator('details a').first()).toHaveAttribute(
          'lang',
          'en',
        );
        await expect(policy.locator('details a').first()).toHaveAttribute(
          'href',
          /^https:\/\//,
        );
        await fits(page);
        await page.reload();
        await expect(
          page.getByRole('heading', { name: 'Immigration', exact: true }),
        ).toBeVisible();
        expect(errors).toEqual([]);
      });

      test('Radar exposes the original notice and Studio exports its figures', async ({
        page,
        request,
      }) => {
        await page.goto('/en/radar/');
        const firstRound = page.locator('#first-round');
        await expect(firstRound.getByRole('table').first()).toBeVisible();
        const surveys = firstRound.locator('details.en-radar-survey');
        const records = await surveys.evaluateAll((rows) =>
          rows.map((row) =>
            row
              .querySelector<HTMLAnchorElement>('.en-poll-sources a[hreflang]')
              ?.hash.slice(1),
          ),
        );
        const scenarios = records.map((id) =>
          polls.find((poll) => poll.id === id),
        );
        const notice = scenarios.findIndex(
          (poll) => poll && poll.noticeRole !== 'rapport',
        );
        expect(notice).toBeGreaterThanOrEqual(0);
        const report = scenarios.findIndex(
          (poll) => poll?.noticeRole === 'rapport',
        );
        const selected = new Set([0, notice]);
        if (report >= 0) selected.add(report);
        for (const index of selected) {
          const survey = surveys.nth(index);
          const poll = scenarios[index]!;
          const source = sources.find((row) => row.id === poll.noticeSource)!;
          if (!(await survey.evaluate((row) => row.hasAttribute('open'))))
            await survey.locator(':scope > summary').click();
          await survey
            .getByText('Scenario A · Method and original sources', {
              exact: true,
            })
            .click();
          const label =
            poll.noticeRole === 'rapport'
              ? 'Pollster’s report'
              : 'Official notice';
          const link = survey.getByRole('link', {
            name: label + ', page ' + poll.noticePage,
            exact: true,
          });
          await expect(link).toBeVisible();
          await expect(link).toHaveAttribute('href', /^https:\/\/.+#page=\d+$/);
          await expect(link).toHaveAttribute(
            'href',
            source.url.split('#')[0] + '#page=' + poll.noticePage,
          );
        }
        await expect(
          page.locator('#run-offs').getByRole('table').first(),
        ).toBeVisible();
        await fits(page);

        await page.goto('/en/studio/');
        await page.getByRole('link', { name: 'Run-off', exact: true }).click();
        await expect(
          page.getByRole('heading', { name: 'Run-off voting intentions' }),
        ).toBeVisible();
        const svgLink = page.getByRole('link', { name: 'SVG', exact: true });
        const svg = await (
          await request.get((await svgLink.getAttribute('href'))!)
        ).text();
        expect(svg).toContain('studio-watermark');
        expect(svg).toContain('Polradar chart · CC BY 4.0');
        expect(svg).toContain('Data and credits · polradar.fr/en/licences/');
        expect(svg).toContain('https://polradar.fr/en/licences/');
        expect(svg).toMatch(/#page=\d+/);
        expect(svg).toContain('Run-off voting intentions');
        const csvLink = page.getByRole('link', { name: 'CSV', exact: true });
        await expect(csvLink).toHaveAttribute(
          'href',
          '/en/studio/run-off-csv.txt',
        );
        await expect(csvLink).toHaveAttribute(
          'download',
          /^polradar-run-off-.*\.csv$/,
        );
        const csv = await (
          await request.get((await csvLink.getAttribute('href'))!)
        ).text();
        expect(csv).toContain('"Voting intention (%)"');
        expect(csv).toContain('"https://polradar.fr/en/licences/"');
        expect(csv).toMatch(/#page=\d+/);
        await page.getByText('Embed the live chart', { exact: true }).click();
        await expect(page.getByLabel('HTML embed code')).toHaveValue(
          /https:\/\/polradar\.fr\/en\/studio\/run-off\.svg/,
        );
        const downloaded = page.waitForEvent('download');
        await page.getByRole('button', { name: 'PNG', exact: true }).click();
        const download = await downloaded;
        expect(download.suggestedFilename()).toMatch(
          /^polradar-run-off-.*\.png$/,
        );
        const { format, width, hasAlpha } = await sharp(
          await readFile((await download.path())!),
        ).metadata();
        expect({ format, width, hasAlpha }).toEqual({
          format: 'png',
          width: 896,
          hasAlpha: true,
        });
        await fits(page);
      });
    },
  );
}

test('all topic records remain accessible beyond the first two at 320 pixels', async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const path = '/en/candidates/philippe/policies/europe/';
  const response = await request.get('/en/compare/europe/philippe.json');
  expect(response.ok()).toBe(true);
  const records = (await response.json()) as {
    title: string;
    href: string;
    sources: { url: string }[];
  }[];
  expect(records.length).toBeGreaterThan(2);

  await page.goto('/en/candidates/philippe/');
  await page
    .locator('a[href="' + path + '"]')
    .first()
    .click();
  await expect(page.locator('main article.en-policy')).toHaveCount(
    records.length,
  );
  const third = page.locator('main article.en-policy').nth(2);
  await expect(third.locator('h3')).toHaveText(records[2].title);
  await third.getByText('Original sources', { exact: true }).click();
  await expect(third.locator('details a').first()).toHaveAttribute(
    'href',
    records[2].sources[0].url,
  );
  await fits(page);

  await page.goto('/en/compare/');
  const panel = page.getByRole('tabpanel', { name: 'Édouard Philippe' });
  await expect(panel.locator('article')).toHaveCount(2);
  await panel.getByRole('link', { name: 'Show more policies' }).click();
  await expect(panel.locator('article')).toHaveCount(
    Math.min(records.length, 14),
  );
  await expect(panel.locator('article h3').nth(2)).toHaveText(records[2].title);
  await page.getByRole('tab', { name: 'Jean-Luc Mélenchon' }).click();
  await expect(
    page.getByRole('tabpanel', { name: 'Jean-Luc Mélenchon' }),
  ).toBeVisible();
  await fits(page);
});

test('Filtered proposals retain English citations with the French wording available on request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/en/proposals/');
  await page
    .locator('#en-proposal-filters select[name=candidate]')
    .selectOption('attal');
  const list = page.locator('#en-proposal-results .en-policy').first();
  await expect(list.locator('h3 a')).toHaveAttribute(
    'href',
    /^\/en\/records\//,
    { timeout: 15000 },
  );
  const summary = list.locator('details > summary').first();
  await summary.press('Enter');
  const ref = list.locator('.en-sources li').first();
  await expect(ref.locator('a')).toHaveAttribute('lang', 'en');
  await expect(ref.locator('[lang=en].en-source-locator')).toBeVisible();
  await ref.getByText('Source reference (French)').press('Enter');
  await expect(ref.locator('[lang=fr].en-source-locator')).toBeVisible();
  await fits(page);
});

test('A mismatched translation index leaves the original references accessible', async ({
  page,
}) => {
  await page.route('**/en/proposals/references.json', (route) =>
    route.fulfill({ json: { titles: {}, locators: {} } }),
  );
  await page.goto(
    '/en/compare/#comparaison?theme=immigration&c=melenchon%2Cattal',
  );
  await expect(
    page.getByRole('heading', { name: 'Immigration', exact: true }),
  ).toBeVisible();
  const policy = page.locator('[data-compare-panel] article.en-policy').first();
  await policy.getByText('Original sources', { exact: true }).press('Enter');
  await expect(policy.getByRole('status')).toContainText(
    'English references are unavailable',
  );
  await expect(policy.locator('.en-sources a').first()).toHaveAttribute(
    'lang',
    'fr',
  );
});
