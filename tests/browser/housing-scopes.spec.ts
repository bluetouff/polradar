import { expect, test } from '@playwright/test';

test('les objectifs de logement conservent leur périmètre et leur source', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    '/comparer/#comparaison?theme=logement&c=roussel%2Cphilippe&question=logement-offre-bati',
  );
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await expect(page.locator('#comparison-note')).toContainText(
    'moyenne calculée',
  );
  await page.getByRole('tab', { name: 'Édouard Philippe' }).click();
  const philippe = page.locator('.measure-row').filter({
    has: page.getByRole('link', {
      name: 'Mettre quatre millions de logements sur le marché en dix ans',
      exact: true,
    }),
  });
  await expect(philippe.locator('h4 a')).toHaveAttribute('href', /#version-2$/);
  await expect(philippe).toContainText('sans ventilation annoncée');
  const details = philippe.locator('details summary');
  await details.focus();
  await page.keyboard.press('Enter');
  await expect(
    philippe.locator('details[open] a[href*="IbGpIqlMfh0"]'),
  ).toHaveAttribute(
    'href',
    'https://www.youtube.com/watch?v=IbGpIqlMfh0&t=530s',
  );
  await page.getByRole('tab', { name: 'Fabien Roussel' }).click();
  const roussel = page.locator('.measure-row').filter({
    has: page.getByRole('link', {
      name: 'Produire 200 000 logements sociaux par an',
      exact: true,
    }),
  });
  await expect(roussel.locator('h4 a')).toHaveAttribute('href', /#version-2$/);
  await expect(roussel).toContainText('objectif distinct');
  await expect(page.locator('#comparison-note')).toContainText('19 novembre');
  await expect(page.locator('#comparison-metrics')).not.toContainText(
    /400\s?000|4\s?000\s?000|2\s?000\s?000/,
  );
});
