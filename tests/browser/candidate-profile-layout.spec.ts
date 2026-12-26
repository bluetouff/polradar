import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 360, height: 740 }, javaScriptEnabled: false });

test('la première proposition et ses références sont accessibles sur mobile sans script', async ({
  page,
}) => {
  await page.goto('/candidats/philippe/');
  const entry = page.getByRole('navigation', {
    name: 'Propositions et sources',
  });
  await expect(
    entry.getByRole('link', { name: 'Sources citées' }),
  ).toHaveAttribute('href', '/documents/candidats/philippe/');
  const proposal = page.locator('.candidate-theme .measure-row').first();
  await expect(proposal.getByRole('heading')).toBeInViewport({ ratio: 1 });
  const source = proposal.locator('.measure-links a').first();
  await expect(source).toBeInViewport({ ratio: 1 });
  await entry.getByRole('link', { name: 'Propositions' }).press('Enter');
  await expect(page.locator('#mesures-du-candidat')).toBeFocused();
  await source.press('Enter');
  await expect(page).toHaveURL(/\/mesures\/[^/]+\/#sources$/);
  await expect(page.locator('#sources')).toBeInViewport();
});

test('English proposals expose their original sources and register on mobile', async ({
  page,
}) => {
  await page.goto('/en/candidates/philippe/');
  const entry = page.getByRole('navigation', { name: 'Proposals and sources' });
  const documents = entry.getByRole('link', { name: 'Cited documents' });
  await expect(documents).toBeInViewport({ ratio: 1 });
  const proposal = page.locator('.en-topics .en-policy').first();
  await expect(proposal.getByRole('heading')).toBeInViewport({ ratio: 1 });
  const sources = proposal.getByText('Original sources', { exact: true });
  await expect(sources).toBeInViewport({ ratio: 1 });
  await sources.focus();
  await sources.press('Enter');
  await expect(proposal.locator('details a').first()).toHaveAttribute(
    'href',
    /^https:\/\//,
  );
  await expect(proposal.locator('details a').first()).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await documents.press('Enter');
  await expect(page).toHaveURL(/\/en\/documents\/candidates\/philippe\/$/);
});
