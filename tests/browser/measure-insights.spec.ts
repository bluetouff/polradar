import { expect, test } from '@playwright/test';
import { pagePath, pageSize } from '../../src/lib/pagination';

for (const en of [false, true]) {
  const base = en ? '/en/proposals/' : '/mesures/';
  const prefix = en ? '#en-proposal' : '#measure';
  const name = en ? 'With charts' : 'Avec graphique';
  const target = en ? '/en/records/' : '/mesures/';
  const hash = en ? '#economic-context' : '#repere-economique';

  test(
    base + ' · graphiques sur tout le catalogue et retour à la page initiale',
    async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 800 });
      const start = pagePath(base, 2);
      await page.goto(start + '#resultats');
      const results = page.locator('#resultats');
      await expect(results).toBeFocused();
      const rows = page.locator(prefix + '-results > article');
      const before = await rows.locator('h3').allTextContents();
      const filter = page.getByRole('checkbox', { name: new RegExp(name) });
      await expect(filter).toBeVisible();
      const total = Number(
        await page.locator('#measure-chart-filter span').innerText(),
      );
      expect(total).toBeGreaterThan(pageSize);
      await expect(filter).toHaveAccessibleName(name + ' ' + total);
      await filter.press('Space');
      await expect(filter).toBeChecked();
      await expect(filter).toBeFocused();
      const links = new Set<string>();
      for (let offset = 0; offset < total; offset += pageSize) {
        if (offset) {
          await results
            .getByRole('link', { name: en ? 'Next page' : 'Page suivante' })
            .first()
            .press('Enter');
          await expect(results).toBeFocused();
        }
        const size = Math.min(pageSize, total - offset);
        await expect(rows.locator('a[data-economy]')).toHaveCount(size);
        await expect(rows).toHaveCount(size);
        for (const row of await rows.all()) {
          const url = await row.locator('h3 a').first().getAttribute('href');
          expect(url?.startsWith(target)).toBe(true);
          await expect(row.locator('a[data-economy]')).toHaveAttribute(
            'href',
            url + hash,
          );
          links.add(url!);
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      expect(links.size).toBe(total);
      expect(links.has(target + 'herlin-prelevements-obligatoires/')).toBe(
        true,
      );
      await page.reload();
      await expect(filter).toBeChecked();
      await expect(rows.last().locator('a[data-economy]')).toBeVisible();
      await filter.uncheck();
      await expect(page).toHaveURL(start);
      await expect(rows.locator('h3')).toHaveText(before);
    },
  );

  test(
    base + ' · candidat, texte, archives et retrait du filtre vide',
    async ({ page }) => {
      await page.goto(base + '#charts=1');
      const filter = page.locator('#measure-chart-filter input');
      const count = page.locator('#measure-chart-filter span');
      const rows = page.locator(prefix + '-results > article');
      const form = page.locator(prefix + '-filters');
      await expect(filter).toBeChecked();
      await form.locator('[name=candidate]').selectOption('philippe');
      await expect(count).toHaveText('1');
      await expect(rows).toHaveCount(1);
      const chart = rows.locator('a[data-economy]');
      await expect(chart).toHaveAttribute(
        'href',
        target + 'philippe-fiscalite-1/' + hash,
      );
      await form.locator('[name=q]').fill(en ? 'deficit' : 'déficit');
      await expect(page.locator('#resultats')).toHaveAttribute(
        'data-catalogue-state',
        'results',
        { timeout: 15000 },
      );
      await expect(chart).toHaveAttribute(
        'href',
        target + 'philippe-fiscalite-1/' + hash,
      );
      await expect(filter).toBeChecked();
      await form.locator('[name=q]').fill('');
      await form.locator('[name=scope]').selectOption('archive');
      await expect(count).toHaveText('0');
      await expect(rows).toHaveCount(0);
      await expect(filter).toBeVisible();
      await filter.uncheck();
      await expect(filter).toBeHidden();
      await expect(rows.locator('a[data-economy]')).toHaveCount(0);
      await page.goBack();
      await expect(filter).toBeChecked();
      await expect(count).toHaveText('0');
    },
  );
}
