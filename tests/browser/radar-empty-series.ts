import { expect, type Page } from '@playwright/test';
import polls from '../../src/data/polls.json' with { type: 'json' };
import { dayDifference, recentDays } from '../../src/lib/radar/polls.mjs';

export async function expectEmptySeries(
  page: Page,
  data: { asOf: string; methodologyReviewedThrough: string; series: unknown[] },
  language: 'fr' | 'en',
) {
  // Check fieldwork dates independently of the series emitted by the build.
  const eligible = polls.filter(
    (row) =>
      row.published &&
      row.published <= data.asOf &&
      row.question?.status === 'verifiee' &&
      row.question.checked &&
      row.question.checked <= data.methodologyReviewedThrough &&
      row.fieldworkEnd &&
      dayDifference(row.fieldworkEnd, data.asOf) < recentDays,
  );
  expect(eligible.map((row) => row.id)).toEqual([]);
  expect(data.series).toEqual([]);
  const en = language === 'en';
  const empty = page.locator('#series .radar-absence');
  await expect(empty).toBeVisible();
  await expect(empty).toContainText(
    en
      ? 'There are no documented readings for this period.'
      : 'Aucune mesure documentée pour cette période.',
  );
  await expect(empty.getByRole('link')).toHaveAttribute(
    'href',
    en ? '/en/polls/' : '/sondages/',
  );
  await expect(page.locator('#series-group')).toHaveCount(0);
}
