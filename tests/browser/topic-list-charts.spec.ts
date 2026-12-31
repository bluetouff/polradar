import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import measures from '../../src/data/measures.json' with { type: 'json' };
import themes from '../../src/data/themes.json' with { type: 'json' };

function illustratedTopics() {
  const catalogue = readFileSync('dist/mesures/index.html', 'utf8');
  const positions = catalogue
    .match(/data-chart-positions="([\d ]+)"/)![1]
    .split(' ');
  const counts = new Map<string, number>();
  for (const index of positions) {
    const { theme, scope } = measures[Number(index)];
    expect(scope).not.toBe('archive');
    counts.set(theme, (counts.get(theme) ?? 0) + 1);
  }
  return counts;
}

for (const en of [false, true]) {
  const base = en ? '/en/topics/' : '/themes/';
  const budget = base + (en ? 'budget/' : 'fiscalite/');
  const charts =
    budget + (en ? 'with-charts/' : 'avec-graphique/') + '#resultats';
  const name = en ? 'With charts' : 'Avec graphique';

  test(
    base + ' · filtrer les thèmes, conserver les totaux et partager la vue',
    async ({ page }) => {
      const counts = illustratedTopics();
      await page.setViewportSize({ width: 320, height: 820 });
      await page.goto(base);
      const filter = page.getByRole('checkbox', {
        name: name + ' ' + counts.size,
        exact: true,
      });
      const visible = page.locator('#topic-list .topic-card:visible');
      await expect(visible).toHaveCount(themes.length);
      await expect(filter).toHaveAttribute('aria-controls', 'topic-list');
      const before = await visible.locator('.atlas-count').allTextContents();
      await filter.press('Space');
      await expect(filter).toBeFocused();
      await expect(filter).toBeChecked();
      await expect(page).toHaveURL(base + '#charts=1');
      await expect(visible).toHaveCount(counts.size);
      for (const [id, count] of counts) {
        const row = visible.filter({ has: page.locator('#title-' + id) });
        await expect(row.locator('.atlas-charts')).toHaveText(
          count + (en ? ' with charts' : ' avec graphique'),
        );
        await expect(row.locator('.atlas-count b')).toHaveText(
          String(
            measures.filter((m) => m.theme === id && m.scope !== 'archive')
              .length,
          ),
        );
      }
      await page.reload();
      await expect(filter).toBeChecked();
      await expect(visible).toHaveCount(counts.size);
      await filter.uncheck();
      await expect(page).toHaveURL(base);
      await expect(visible.locator('.atlas-count')).toHaveText(before);
      await page.goBack();
      await expect(filter).toBeChecked();
      await expect(visible).toHaveCount(counts.size);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.goto(base + '#charts=0');
      await expect(filter).not.toBeChecked();
      await expect(visible).toHaveCount(themes.length);
    },
  );

  test.describe(base + ' · liste sans JavaScript', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 800 },
    });
    test('le titre ouvre le thème complet et le badge ouvre ses seules mesures illustrées', async ({
      page,
    }) => {
      const counts = illustratedTopics();
      await page.goto(base);
      await page
        .getByRole('checkbox', { name: new RegExp(name) })
        .press('Space');
      const visible = page.locator('#topic-list .topic-card:visible');
      await expect(visible).toHaveCount(counts.size);
      const row = visible.filter({ has: page.locator('#title-fiscalite') });
      await expect(row.locator('h2 a')).toHaveAttribute('href', budget);
      const badge = row.locator('.atlas-charts');
      await expect(badge).toHaveAttribute('href', charts);
      await badge.click();
      await expect(page).toHaveURL(charts);
      await expect(page.locator('#resultats')).toHaveAttribute(
        'data-total',
        String(counts.get('fiscalite')),
      );
      await expect(
        page.locator('#resultats a[data-economy]').first(),
      ).toBeVisible();
      await page.goto(base);
      await row.locator('h2 a').press('Enter');
      await expect(page).toHaveURL(budget);
    });
  });
}
