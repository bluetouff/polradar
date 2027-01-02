import { expect, test } from '@playwright/test';

for (const en of [false, true]) {
  const language = en ? 'EN' : 'FR';
  const profiles = en ? '/en/candidates/' : '/candidats/';
  const briefs = en ? '/en/briefs/' : '/breves/';
  const anchor = en ? '#economic-context' : '#repere-economique';
  const claims = en ? '/en/economy/claims/' : '/economie/declarations/';
  const records = en ? '/en/records/' : '/mesures/';
  const hundred = en ? 'per-100-euros' : 'sur-100-euros';

  test.describe(language + ' · Repères économiques sans script', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 800 },
    });

    test('le raccourci mène aux comptes et à la mesure correspondante', async ({
      page,
    }) => {
      for (const [candidate, record, tone] of [
        ['philippe', 'philippe-fiscalite-1', 'blue'],
        ['retailleau', 'retailleau-trajectoire-depenses-2032', 'mint'],
      ]) {
        await page.goto(profiles + candidate + '/');
        const panel = page.locator(anchor);
        await page
          .locator('.profile-tools a[href="' + anchor + '"]')
          .press('Enter');
        await expect(panel).toBeFocused();
        await expect(panel.locator('[data-insight]')).toHaveAttribute(
          'data-insight',
          tone,
        );
        await expect(panel.locator('.proposal')).toHaveAttribute(
          'href',
          records + record + '/',
        );
        await panel.getByRole('radio', { checked: true }).press('ArrowLeft');
        await expect(panel.getByRole('radio', { checked: true })).toHaveValue(
          tone === 'blue' ? '2020' : '2024',
        );
        await panel.locator('summary').press('Enter');
        await expect(panel.locator('.proof a')).toHaveCount(1);
        await expect(panel.locator('.proof a')).toBeVisible();
        await expect(panel).not.toContainText('Mercier');
        expect(
          await panel.evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
      }
    });

    test('la frise reprend les deux dates, les unités et le bon intervenant', async ({
      page,
    }) => {
      await page.goto(profiles + 'lisnard/');
      const panel = page.locator(anchor);
      await expect(
        panel.locator('.speech-events time').first(),
      ).toHaveAttribute('datetime', '2026-06-25');
      await expect(panel.locator('.speech-events time').last()).toHaveAttribute(
        'datetime',
        '2026-07-03',
      );
      await expect(panel.locator('.speech-events a')).toHaveText([
        'Insee',
        'David Lisnard',
      ]);
      await expect(panel.locator('.speech-events b')).toHaveText(
        en ? ['€3,536.1bn', '€3,536bn'] : ['3 536,1 Md€', '3 536 Md€'],
      );
      await expect(panel.locator('.finding')).toHaveText(
        en ? 'Matches when rounded' : 'Concorde à l’arrondi',
      );
      await expect(panel.locator('.next a')).toHaveAttribute(
        'href',
        claims + '#lisnard-dette-publique-t1-2026',
      );

      await page.goto(profiles + 'herlin/');
      await expect(panel.locator('.finding')).toHaveAttribute(
        'data-matches',
        'false',
      );
      await expect(panel.locator('.speech-events b')).toHaveText(
        en ? ['43.6%', '48%'] : ['43,6 %', '48 %'],
      );

      await page.goto(briefs + 'lepen-retraites-premier-emploi/');
      await expect(panel.locator('.speech-events a')).toHaveText([
        'COR',
        'Marine Le Pen',
      ]);
      await expect(panel.locator('.speech-events time').last()).toHaveAttribute(
        'datetime',
        '2026-10-16',
      );
      await expect(panel.locator('.next a')).toHaveAttribute(
        'href',
        claims + '#lepen-depenses-retraite-2025',
      );
      await panel.locator('summary').press('Enter');
      await expect(
        panel.locator('.proof a[href^="https://"]:visible'),
      ).toHaveCount(2);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    });

    test('les finances locales, le même candidat sur un autre sujet et les retraits ne suffisent pas', async ({
      page,
    }) => {
      for (const url of [
        briefs + 'le-havre-enquete-depenses-communaute-urbaine/',
        briefs + 'lisnard-industrie-france-industrie-decembre-2026/',
        profiles + 'ruffin/',
        profiles + 'kazib/',
      ]) {
        expect((await page.goto(url))?.ok()).toBe(true);
        await expect(
          page.locator(
            '.economy-context, .profile-tools a[href="' + anchor + '"]',
          ),
        ).toHaveCount(0);
      }
    });
  });

  test(
    language + ' · les brèves conservent la période dans le lien de la carte',
    async ({ page }) => {
      const path =
        briefs + 'bercy-mission-economistes-deficit-presidentielle-2027/';
      await page.goto(path);
      const panel = page.locator(anchor);
      await expect(panel.locator('[data-insight]')).toHaveAttribute(
        'id',
        hundred,
      );
      await panel.getByRole('radio', { name: '2023' }).check();
      const href = await panel.locator('.permalink').getAttribute('href');
      expect(href).toContain(path + '?' + hundred + '=2023#' + hundred);
      await page.goto(href!);
      await expect(panel.getByRole('radio', { name: '2023' })).toBeChecked();
      await page.goto(briefs + 'bnp-paribas-programmes-budget-retraites/');
      await expect(panel.getByRole('img')).toHaveCount(2);
      await expect(panel.locator('.proposal')).toHaveCount(0);
    },
  );
}
