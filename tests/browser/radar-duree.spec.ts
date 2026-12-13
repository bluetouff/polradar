import { test, expect } from '@playwright/test';

type Entry = { id: string; candidat: string; etat: string };
type Duree = {
  sourceCommit: string;
  signaux: (Entry & { vagues: { etat?: string; delai?: number }[] })[];
  historique: (Entry & { frequence: string; cause: string })[];
};

test('Suivi au clavier, première vague indéterminée puis verdict daté sans nouvelle enquête', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/radar/duree.json');
  expect(response.ok()).toBe(true);
  const doc: Duree = await response.json();
  const signal = doc.signaux.find(
    (s) => s.etat === 'indetermine' && s.vagues.at(-1)?.etat === 'confirme',
  )!;
  const history = doc.historique.find(
    (e) =>
      e.cause === 'expiration' &&
      e.etat !== 'absent' &&
      e.frequence === 'jamais',
  )!;
  expect(signal).toBeDefined();
  expect(history).toBeDefined();
  await page.setViewportSize({ width: 320, height: 850 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/radar/evolutions/');
  await page.locator('[data-view="duree"]').press('Enter');
  const person = page.locator('#rd-person');
  await person.selectOption(signal.candidat);
  await page.locator('#rd-signal').selectOption(signal.id);
  await expect(page.locator('#rd-verdict')).toContainText(
    'Résultat indéterminé après ' + signal.vagues[2].delai,
  );
  await expect(page.locator('#rd-graph')).toContainText('signal confirmé');
  await page.locator('#rd-evidence summary').press('Enter');
  await expect(page.locator('#rd-evidence li')).toHaveCount(
    signal.vagues.length,
  );
  await person.selectOption(history.candidat);
  await page.locator('#rd-freq').selectOption(history.frequence);
  await page.locator('#rd-event').selectOption(history.id);
  await expect(page.locator('#rd-history')).toContainText('sans nouveau test');
  const citation = page.getByRole('link', { name: 'Lien du verdict' });
  await expect(citation).toHaveAttribute(
    'href',
    '/radar/evolutions/#vue=duree&ref=' +
      history.id +
      '&edition=' +
      doc.sourceCommit,
  );
  await citation.press('Enter');
  await page.reload();
  await expect(person).toHaveValue(history.candidat);
  await expect(page.locator('#rd-freq')).toHaveValue(history.frequence);
  await expect(page.locator('#rd-event')).toHaveValue(history.id);
  expect(
    await page.locator('#rd').evaluate((n) => n.scrollWidth - n.clientWidth),
  ).toBeLessThanOrEqual(1);
  await page.goto(
    '/radar/evolutions/#vue=duree&ref=' + history.id + '&ref=' + signal.id,
  );
  await expect(page.locator('#rd-notice')).toContainText('indisponible');
  await expect(page.locator('#rd-live')).toBeHidden();
  expect(errors).toEqual([]);
});
