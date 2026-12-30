import { test, expect } from '@playwright/test';
import statements from '../../src/data/economic-statements.json' with { type: 'json' };
import translations from '../../src/data/english-economic-statements.json' with { type: 'json' };

const selection = [
  ['labib-depenses-publiques-2025', 'mint'],
  ['juvin-deficit-2025', 'blue'],
  ['mercier-dette-2025', 'plum'],
] as const;

for (const en of [false, true]) {
  const path = en ? '/en/radar/' : '/radar/';
  const checks = en ? '/en/economy/claims/' : '/economie/declarations/';
  const anchor = en ? '#economic-claims' : '#declarations-chiffrees';
  const id = en ? 'per-100-euros' : 'sur-100-euros';

  test.describe(path + ' · Déclarations chiffrées sans JavaScript', () => {
    test.use({
      javaScriptEnabled: false,
      viewport: { width: 320, height: 820 },
    });
    test('chaque citation est suivie du bon graphique, avec sa source et sa date', async ({
      page,
    }) => {
      await page.goto(path);
      await page
        .locator('a[href="' + anchor + '"]:visible')
        .first()
        .press('Enter');
      const section = page.locator(anchor);
      await expect(section).toBeFocused();
      await expect(page.locator('[data-insight]')).toHaveCount(
        selection.length,
      );
      for (const [key, tone] of selection) {
        const row = statements.find((item) => item.id === key)!;
        const copy = en ? translations[key] : row;
        const panel = section.locator('[data-insight="' + tone + '"]');
        const quote = panel.locator('[data-claim="' + key + '"]');
        await expect(quote.locator('time')).toHaveAttribute(
          'datetime',
          row.statement.date!,
        );
        await expect(quote.locator('.attribution a')).toContainText(
          row.speaker.split(' · ')[0],
        );
        await expect(quote.locator('.attribution a')).toHaveAttribute(
          'href',
          row.statement.url,
        );
        await expect(quote.locator('.topic')).toHaveAttribute(
          'href',
          checks + '#' + key,
        );
        await expect(quote.locator('blockquote')).toHaveAttribute(
          'cite',
          row.statement.url,
        );
        await expect(quote.locator('blockquote')).toHaveText(
          en ? '“' + copy.quote + '”' : '« ' + copy.quote + ' »',
        );
        await expect(quote.locator('blockquote strong')).toHaveCount(1);
        await expect(
          panel.locator('[data-claim] + .insight-heading h3'),
        ).toBeVisible();
        await panel.locator('summary').press('Enter');
        await expect(panel.locator('.proof a').first()).toHaveAttribute(
          'href',
          row.statement.url,
        );
        if (en)
          await expect(panel.locator('.proof [lang=fr]')).toContainText(
            row.quote,
          );
        await panel.locator('summary').press('Enter');
      }
      const spending = section.locator('#' + id);
      await spending.getByRole('radio', { name: '2025' }).press('ArrowLeft');
      await expect(spending.getByRole('radio', { name: '2024' })).toBeFocused();
      await expect(spending.locator('dd:visible')).toHaveText(
        en ? ['€89.89', '€10.11'] : ['89,89 €', '10,11 €'],
      );
      await expect(
        section.locator('[data-insight=blue] svg[role=img]:visible'),
      ).toHaveCount(2);
      const events = section.locator('.speech-events');
      await expect(events.locator('li b')).toHaveText(
        en ? ['115.6%', '115.7%', '115.6%'] : ['115,6 %', '115,7 %', '115,6 %'],
      );
      await expect(events.locator('li a').last()).toHaveText('Estelle Mercier');
      await expect(section.locator('.finding')).toHaveAttribute(
        'data-matches',
        'false',
      );
      expect(
        await section.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      await page.evaluate(async () => {
        document.documentElement.style.setProperty(
          'font-size',
          '200%',
          'important',
        );
        await document.fonts.ready;
      });
      expect(
        await section.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      expect(
        await section
          .locator('.years label')
          .evaluateAll(
            (labels) =>
              labels.every((label) => label.scrollWidth <= label.clientWidth) &&
              labels[3].getBoundingClientRect().top >=
                labels[0].getBoundingClientRect().bottom,
          ),
      ).toBe(true);
    });
  });
  test(
    path + ' · le partage garde la citation et la période dans le Radar',
    async ({ page }) => {
      await page.goto(path);
      const section = page.locator(anchor);
      const deficit = section.locator('[data-insight=blue]');
      const period = en
        ? 'two-figures-two-stories'
        : 'deux-chiffres-deux-discours';
      await deficit.getByRole('radio').first().press('ArrowRight');
      const link = await deficit.locator('.permalink').getAttribute('href');
      expect(link).toContain(path + '?' + period + '=2020#' + period);
      await page.goto(link!);
      await expect(deficit.locator('blockquote')).toBeInViewport();
      await expect(deficit.getByRole('radio', { checked: true })).toHaveValue(
        '2020',
      );
      await expect(
        section.locator('#' + id).getByRole('radio', { checked: true }),
      ).toHaveValue('2025');
      await deficit.locator('.topic').press('Enter');
      await expect(page).toHaveURL(new RegExp(checks + '#juvin-deficit-2025$'));
      await expect(page.locator('#juvin-deficit-2025')).toBeInViewport();
    },
  );
}
