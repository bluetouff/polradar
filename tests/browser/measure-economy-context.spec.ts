import { expect, test } from '@playwright/test';

const spending = 'retailleau-trajectoire-depenses-2032';
const levies = 'herlin-prelevements-obligatoires';
const claim = levies + '-2025';

for (const en of [false, true]) {
  const root = en ? '/en/records/' : '/mesures/';
  const checks = en ? '/en/economy/claims/' : '/economie/declarations/';
  const accounts = en
    ? '/en/economy/public-finances/'
    : '/economie/finances-publiques/';
  const placement = '.measure-lead + .economy-context';

  test.describe(root + ' · Repères sur les propositions chiffrées', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 800 },
    });

    test('une carte sous la proposition, avec choix de période et sources au clavier', async ({
      page,
    }) => {
      for (const [id, tone, year] of [
        [spending, 'mint', '2024'],
        ['philippe-fiscalite-1', 'blue', '2020'],
      ]) {
        await page.goto(root + id + '/');
        const panel = page.locator(placement);
        await expect(page.locator('[data-insight]')).toHaveCount(1);
        await expect(panel.locator('[data-insight]')).toHaveAttribute(
          'data-insight',
          tone,
        );
        await expect(panel.locator('.context-label')).toContainText(
          en ? 'Public accounts' : 'Comptes publics',
        );
        await expect(panel.locator('.proposal')).toHaveCount(0);
        await expect(panel.locator('.next a')).toHaveAttribute(
          'href',
          accounts + '#accounts-title',
        );
        await panel.getByRole('radio', { checked: true }).press('ArrowLeft');
        const selected = panel.getByRole('radio', { checked: true });
        await expect(selected).toBeFocused();
        await expect(selected).toHaveValue(year);
        await expect(panel.locator('.insight-view:visible')).toContainText(
          year,
        );
        await panel.locator('summary').press('Enter');
        await expect(panel.locator('.proof a:visible')).toHaveText(/Insee/);
        expect(
          await page.locator('html').evaluate((el) => el.scrollWidth),
        ).toBeLessThanOrEqual(320);
      }
    });

    test('la cible et le chiffre cité dans le même texte restent distincts', async ({
      page,
    }) => {
      await page.goto(root + levies + '/');
      const panel = page.locator(placement);
      await expect(page.locator('h1')).toContainText(/35\s*%/);
      await expect(panel.locator('.speech-events a')).toHaveText([
        'Insee',
        'Philippe Herlin',
      ]);
      await expect(panel.locator('.speech-events b')).toHaveText(
        en ? ['43.6%', '48%'] : ['43,6 %', '48 %'],
      );
      await expect(
        panel.locator('.speech-events time').first(),
      ).toHaveAttribute('datetime', '2026-05-29');
      await expect(panel.locator('.speech-events time').last()).toHaveAttribute(
        'datetime',
        '2026-06-28',
      );
      const link = page.locator('a[href="' + checks + '#' + claim + '"]');
      await expect(link).toHaveCount(1);
      await panel.locator('.next a').press('Enter');
      await expect(page).toHaveURL(new RegExp(checks + '#' + claim + '$'));
      await expect(
        page.locator('#' + claim + ' a[href="' + root + levies + '/"]'),
      ).toBeVisible();
    });

    test('une déclaration liée, un montant sectoriel ou une intention non chiffrée ne suffisent pas', async ({
      page,
    }) => {
      for (const id of [
        'herlin-baisse-tranches-superieures-ir',
        'melenchon-livre-depenses-culture-un-pourcent-pib',
        'riner-reorienter-depenses-publiques',
      ]) {
        expect((await page.goto(root + id + '/'))?.ok()).toBe(true);
        await expect(page.locator('.measure-lead')).toBeVisible();
        await expect(
          page.locator('.economy-context, [data-insight]'),
        ).toHaveCount(0);
      }
    });
  });

  test(
    root + ' · le partage conserve la fiche et l’année choisie',
    async ({ page }) => {
      const path = root + spending + '/';
      const id = en ? 'per-100-euros' : 'sur-100-euros';
      await page.goto(path);
      const panel = page.locator(placement);
      await panel.getByRole('radio', { name: '2023' }).check();
      const href = await panel.locator('.permalink').getAttribute('href');
      expect(href).toContain(path + '?' + id + '=2023#' + id);
      await page.goto(href!);
      await expect(panel.getByRole('radio', { name: '2023' })).toBeChecked();
    },
  );
}
