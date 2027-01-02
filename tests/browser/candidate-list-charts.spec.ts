import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import measures from '../../src/data/measures.json' with { type: 'json' };
import { pageSize } from '../../src/lib/pagination';

function chartCounts() {
  // The measures directory and candidate directory must count the same records.
  const catalogue = readFileSync('dist/mesures/index.html', 'utf8');
  const positions = catalogue
    .match(/data-chart-positions="([\d ]+)"/)![1]
    .split(' ');
  const expected = new Map<string, number>();
  for (const position of positions) {
    const { candidate } = measures[Number(position)];
    expected.set(candidate, (expected.get(candidate) ?? 0) + 1);
  }

  return expected;
}

for (const en of [false, true]) {
  const root = en ? '/en/candidates/' : '/candidats/';
  const name = en ? 'With charts' : 'Avec graphique';
  const directory = en ? '/en/proposals/' : '/mesures/';
  const count = (n: number) =>
    n + (en ? ' chart' : ' graphique') + (n > 1 ? 's' : '');

  test(
    root + ' · chaque candidature compte une fois, sur toutes les pages',
    async ({ page }) => {
      const expected = chartCounts();
      await page.setViewportSize({ width: 320, height: 820 });
      await page.goto(root + '?page=2');
      const filter = page.getByRole('checkbox', {
        name: name + ' ' + expected.size,
        exact: true,
      });
      await expect(filter).toBeVisible();
      const people = page.locator('#candidate-list .person:visible');
      const before = await people.locator('h2').allTextContents();
      await filter.press('Space');
      await expect(filter).toBeChecked();
      await expect(filter).toBeFocused();
      await expect(page.locator('[data-withdrawn-registry]')).toBeHidden();
      const seen = new Set<string>();
      for (let offset = 0; offset < expected.size; offset += pageSize) {
        if (offset)
          await page
            .getByRole('link', {
              name: en ? 'Next page' : 'Page suivante',
              exact: true,
            })
            .first()
            .press('Enter');
        await expect(people).toHaveCount(
          Math.min(pageSize, expected.size - offset),
        );
        for (const row of await people.all()) {
          const profile = await row
            .locator('[data-person-link]')
            .getAttribute('href');
          const id = profile!.split('/').at(-2)!;
          expect(expected.has(id)).toBe(true);
          const badge = row.locator('.person-charts');
          await expect(badge).toBeVisible();
          await expect(badge).toHaveText(count(expected.get(id)!));
          await expect(badge).toHaveAttribute(
            'href',
            directory + '#candidate=' + id + '&charts=1',
          );
          seen.add(id);
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      expect(seen).toEqual(new Set(expected.keys()));
      await page.reload();
      await expect(filter).toBeChecked();
      await filter.uncheck();
      await expect(page).toHaveURL(root + '?page=2');
      await expect(people.locator('h2')).toHaveText(before);
    },
  );

  test(
    root + ' · nom, thème, liste et accès direct aux mesures illustrées',
    async ({ page }) => {
      await page.goto(root + '#charts=1');
      const filter = page.locator('#registry-chart-filter input');
      const number = page.locator('#registry-chart-filter span');
      const theme = page.locator('[data-candidate-theme]');
      const people = page.locator('#candidate-list .person:visible');
      await expect(filter).toBeChecked();
      await page.locator('[data-candidate-query]').fill('zemmour');
      await expect(number).toHaveText('1');
      await expect(people).toHaveCount(1);
      await theme.selectOption('retraites');
      await expect(people).toHaveCount(0);
      await expect(number).toHaveText('0');
      await filter.uncheck();
      await expect(people).toHaveCount(1);
      await expect(filter).toBeHidden();
      await expect(people.locator('.person-charts')).toBeHidden();
      await theme.selectOption('fiscalite');
      await filter.check();
      await page.reload();
      await expect(filter).toBeChecked();
      await expect(theme).toHaveValue('fiscalite');
      await expect(number).toHaveText('1');
      if (!en) await page.locator('button[data-layout=liste]').press('Enter');
      const link = people.locator('.person-charts');
      await expect(link).toHaveText(count(2));
      await expect(link).toHaveAccessibleDescription(/Zemmour/);
      await link.press('Enter');
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === directory &&
          new URLSearchParams(url.hash.slice(1)).get('theme') === 'fiscalite',
      );
      await expect(page.locator('#measure-chart-filter input')).toBeChecked();
      await expect(
        page.locator('#resultats article a[data-economy]'),
      ).toHaveCount(2);
    },
  );
}
