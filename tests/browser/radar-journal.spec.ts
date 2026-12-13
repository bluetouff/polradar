import { test, expect } from '@playwright/test';

const journal = '/radar/signaux/#vue=journal';
test('Lien du journal MCP, borne de publication inclusive et reprise au clavier', async ({
  page,
  request,
}) => {
  const feed = await (await request.get('/api/radar/signaux.json')).json();
  const signals: { people: string[]; date: string; headline: string }[] =
    feed.signals;
  const entry = signals.find((s) =>
    s.people.some((p) => p !== 'sonde-le-pen-ou-bardella'),
  )!;
  const id = entry.people.find((p) => p !== 'sonde-le-pen-ou-bardella')!;
  const params = new URLSearchParams({
    depuis: entry.date,
    candidat: id,
    edition: feed.sourceCommit,
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(journal + '&' + params);
  const period = page.locator('#rs-jours');
  await expect(page.locator('#rs-candidat')).toHaveValue(id);
  await expect(period).toHaveValue(entry.date);
  expect(await period.evaluate((node) => node.clientWidth)).toBeGreaterThan(
    220,
  );
  await expect(period.locator('option:checked')).toContainText('Depuis le');
  const expected = signals.filter(
    (s) => s.date >= entry.date && s.people.includes(id),
  );
  await expect(page.locator('#rs-content .rs-entry h3')).toHaveText(
    expected.slice(0, 7).map((s) => s.headline),
  );
  await expect(page.locator('#rs-status')).toContainText(
    'par date de publication',
  );
  await expect(page.locator('#rs-status')).toContainText(
    expected.length + ' sign',
  );
  await page.locator('#rs-candidat').selectOption('');
  await expect(period).toHaveValue(entry.date);
  await expect(page).toHaveURL(new RegExp('depuis=' + entry.date));
  await page.locator('#rs-candidat').selectOption(id);
  await period.focus();
  await period.selectOption('30');
  await expect(period).toBeFocused();
  await expect(page.locator('#rs-candidat')).toHaveValue(id);
  await expect(page).toHaveURL(/jours=30/);
  await expect(page).not.toHaveURL(/depuis=/);
  await page.goBack();
  await expect(period).toHaveValue(entry.date);
  await expect(page.locator('#rs-candidat')).toHaveValue(id);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBe(0);
});

test('Le journal refuse les filtres invalides et les liens d’une autre édition', async ({
  page,
  request,
}) => {
  const feed = await (await request.get('/api/radar/signaux.json')).json();
  const stale = (feed.sourceCommit[0] === 'a' ? 'b' : 'a').repeat(40);
  await page.goto(journal + '&edition=' + stale + '&depuis=' + feed.asOf);
  await expect(page.locator('#rs-alert')).toContainText('autre édition');
  await expect(page.locator('#rs-content .rs-entry')).toHaveCount(0);
  for (const frag of [
    'depuis=2026-02-31',
    'depuis=9999-12-31',
    'depuis=',
    'edition=incorrect',
    'depuis=' + feed.asOf + '&jours=7',
    'depuis=' + feed.asOf + '&depuis=' + feed.asOf,
    'depuis=' + feed.asOf + '&candidat=inconnu',
  ]) {
    await page.goto(journal + '&' + frag);
    await expect(page.locator('#rs-alert')).toContainText('Lien incomplet');
    await expect(page.locator('#rs-content .rs-entry')).toHaveCount(0);
  }
});
