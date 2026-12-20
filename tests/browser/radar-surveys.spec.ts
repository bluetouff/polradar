import { expect, test } from '@playwright/test';
import type { Score } from '../../src/lib/radar/front';
import type { Explorer } from '../../src/lib/radar/explorer-data';
import type { pairs, evidenceFor } from '../../src/lib/radar/data';

type Radar = {
  pairs: typeof pairs;
  evidence: ReturnType<typeof evidenceFor>[];
};

for (const language of ['fr', 'en'] as const) {
  const en = language === 'en';
  const version = en ? 'en anglais' : 'en français';
  const base = en ? '/en/radar/surveys/' : '/radar/enquetes/';
  const picker = en ? '#first-round-selection' : '#hypotheses-selection';
  const number = new Intl.NumberFormat(en ? 'en-GB' : 'fr-FR');
  const percent = (n: number) => number.format(n) + (en ? '%' : ' %');

  test(
    'Les écarts et les duels de chaque enquête suivent les résultats et les pages sources ' +
      version,
    async ({ page, request }) => {
      test.setTimeout(90000);
      const radar: Radar = await (
        await request.get('/api/radar/v1.json')
      ).json();
      const data: Explorer = await (
        await request.get('/api/radar/explorer.json')
      ).json();
      const sources = new Map(radar.evidence.map((e) => [e.id, e]));
      const names = new Map(data.people.map((p) => [p.id, p.name]));
      await page.goto('/radar/enquetes/');
      const surveys = await page
        .locator('.survey-content h2 a')
        .evaluateAll((links) =>
          links.map((a) =>
            new URL((a as HTMLAnchorElement).href).pathname.split('/').at(-2)!,
          ),
        );
      expect(surveys.length).toBeGreaterThan(0);
      for (const survey of surveys) {
        await page.goto(base + survey + '/');
        const first = radar.pairs.filter(
          (p) =>
            p.surveyId === survey && sources.get(p.aId)?.round === 'premier',
        );
        const duels = data.rows.filter(
          (r) =>
            r.survey === survey &&
            r.round === 'second' &&
            r.results.length === 2,
        );
        await expect(page.locator('.radar-comparison')).toHaveCount(
          first.length,
        );
        await expect(page.locator('[data-duel]')).toHaveCount(duels.length);
        for (const width of [320, 1366]) {
          await page.setViewportSize({ width, height: 900 });
          for (const pair of first) {
            if (first.length > 1)
              await page.locator(picker).selectOption(pair.id);
            const panel = page.locator('#' + pair.id);
            await expect(panel).toBeVisible();
            const shown = await panel.evaluate((el) => ({
              links: [...el.querySelectorAll('.rs-lists a')].map((a) =>
                a.getAttribute('href'),
              ),
              total: el.querySelectorAll('[data-radar-pair-row]').length,
              scores: [
                ...el.querySelectorAll<HTMLElement>('[data-difference]'),
              ].map((line) => ({
                id: line.dataset.difference,
                direction: line
                  .querySelector('.rs-person > span')!
                  .textContent!.trim(),
                bars: [...line.querySelectorAll('rect+rect')].map((rect) =>
                  Number(rect.getAttribute('width')),
                ),
                scores: [...line.querySelectorAll('strong')].map((cell) =>
                  cell.lastChild!.textContent!.trim(),
                ),
              })),
            }));
            expect(shown.links).toEqual(
              [pair.aId, pair.bId].map((id) => sources.get(id)!.result.url),
            );
            expect(shown.total).toBe(pair.results.length);
            const top = pair.results
              .filter(
                (r) =>
                  r.aStatus === 'exact' && r.bStatus === 'exact' && r.a !== r.b,
              )
              .sort(
                (a, b) =>
                  Math.abs(b.delta!) - Math.abs(a.delta!) ||
                  a.name.localeCompare(b.name, 'fr'),
              )
              .slice(0, 3);
            expect(shown.scores, pair.id).toEqual(
              top.map((r) => ({
                id: r.id,
                direction: expect.stringMatching(
                  new RegExp(
                    '^' +
                      number.format(Math.abs(r.delta!)).replace('.', '[.]') +
                      ' points? .+ ' +
                      (r.b! > r.a! ? pair.bNumber : pair.aNumber) +
                      '$',
                  ),
                ),
                bars: [r.a, r.b],
                scores: [percent(r.a!), percent(r.b!)],
              })),
            );
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth),
              pair.id,
            ).toBe(width);
          }
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
            survey,
          ).toBe(width);
        }
        for (const row of duels) {
          const duel = page.locator('#' + row.id);
          await expect(
            duel.locator('.radar-duel-references a').first(),
          ).toHaveAttribute('href', row.source);
          if (row.sample != null)
            await expect(
              duel.locator('.radar-duel-base').first(),
            ).toContainText(number.format(row.sample));
          const values = await duel
            .locator('[data-duel-score]')
            .evaluateAll((items) =>
              items.map((item) => [
                item.querySelector('dt span')!.textContent!.trim(),
                item.querySelector('dd')!.textContent!.trim(),
              ]),
            );
          const results: Score[] = row.results;
          for (const r of results) {
            if (r.value !== null && r.below == null)
              expect(values).toContainEqual([
                names.get(r.id),
                percent(r.value),
              ]);
          }
          if (
            results.every((r) => r.value !== null && r.below == null) &&
            Math.abs(results[0].value! + results[1].value! - 100) < 1e-8
          ) {
            await expect(
              duel.locator('.radar-duel-split rect + rect'),
            ).toHaveAttribute(
              'width',
              String(parseFloat(values[0][1].replace(',', '.'))),
            );
          }
        }
      }
    },
  );

  test(
    'Clavier, historique et suivi individuel ' + version,
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.goto(base + 'harris-2026-12-02/');
      await page.evaluate(() => document.fonts.ready);
      const scoresBottom = await page
        .locator('.rs-balance li')
        .first()
        .evaluate((row) => row.getBoundingClientRect().bottom);
      const navTop = await page
        .locator('.publication-header .site-navigation')
        .evaluate((nav) => nav.getBoundingClientRect().top);
      expect(scoresBottom).toBeLessThanOrEqual(navTop);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(base + 'ifop-2026-11-27/');
      const selected = page.locator(picker);
      const start = await selected.inputValue();
      const next = page.locator('[data-step="1"]');
      await next.press('Enter');
      await expect(next).toBeFocused();
      const second = await selected.inputValue();
      expect(second).not.toBe(start);
      expect(new URL(page.url()).hash).toBe('#' + second);
      await page.reload();
      await expect(selected).toHaveValue(second);
      await page.locator('[data-step="-1"]').press('Enter');
      await expect(selected).toHaveValue(start);
      await page.goBack();
      await expect(selected).toHaveValue(second);
      await page.locator('.rf-select select').selectOption('attal');
      const scores = page.locator('#rf-result [data-scenario]');
      await expect(scores).toHaveCount(7);
      await expect(scores.first().locator('td').last()).toHaveText(percent(3));
      await expect(scores.first().locator('a')).toHaveAttribute(
        'href',
        /#page=9$/,
      );
      const chart = page.locator('.radar-comparison:visible');
      const colors = await chart.evaluate((el) =>
        ['.rs-a', '.rs-b'].map((side, i) => [
          getComputedStyle(el.querySelector(side + ' rect+rect')!).fill,
          getComputedStyle(
            el.querySelector(i ? '.radar-score-b' : '.radar-score-a')!,
          ).fill,
        ]),
      );
      for (const [summary, table] of colors) expect(summary).toEqual(table);
      await page.setViewportSize({ width: 320, height: 900 });
      await page.evaluate(() =>
        document.documentElement.style.setProperty(
          'font-size',
          '200%',
          'important',
        ),
      );
      await expect(chart.getByRole('table').first()).toBeVisible();
      expect(
        await chart
          .locator('.radar-table-controls, .radar-hypothesis-table')
          .evaluateAll((nodes) =>
            nodes.every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
      ).toBe(true);
    },
  );
}

test.describe('Catalogue sans script', () => {
  test.use({ javaScriptEnabled: false });
  test('le lien direct ouvre la paire choisie et conserve ses deux sources', async ({
    page,
  }) => {
    await page.goto('/en/radar/surveys/ifop-2026-11-27/');
    const catalogue = page.locator('#first-round-catalogue');
    await catalogue.locator('summary').press('Enter');
    const link = catalogue.locator('a').last();
    const hash = await link.getAttribute('href');
    await link.press('Enter');
    await expect(page.locator('.radar-comparison:visible')).toHaveId(
      hash!.slice(1),
    );
    await expect(
      page.locator('.radar-comparison:visible .rs-lists a'),
    ).toHaveCount(2);
  });
});
