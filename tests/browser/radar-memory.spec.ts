import { test, expect } from '@playwright/test';

const home = '/radar/memoire/';
const path = '/api/radar/memoire.json';
type Event = {
  id: string;
  date: string;
  candidat: string;
  type: string;
  preuves: string[];
  url: string;
};
type Proof = {
  id: string;
  publication: string;
  fin: string;
  resultats: { id: string; qualifie: boolean | null }[];
};
type Memory = {
  sourceCommit: string;
  asOf: string;
  journal: Event[];
  preuves: Proof[];
};
test('Mémoire au clavier, curseur, comparaison, campagne et mouvement contrôlé', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const response = await page.request.get(path);
  expect(response.ok()).toBe(true);
  expect((await response.body()).length).toBeLessThan(2 * 1024 * 1024);
  const doc: Memory = await response.json();
  await page.goto(home);
  const range = page.locator('#rm-range'),
    to = page.locator('#rm-to'),
    from = page.locator('#rm-from');
  await expect(range).toBeVisible();
  await expect(to).toHaveValue(doc.asOf);
  await range.press('ArrowLeft');
  await expect(range).toBeFocused();
  const selected = await to.inputValue();
  expect(selected < doc.asOf).toBe(true);
  await page.locator('#rm-next').press('Enter');
  await expect(to).toHaveValue(doc.asOf);
  await expect(page.locator('#rm-next')).toBeDisabled();
  await page.locator('#rm-prev').press('Enter');
  await expect(to).toHaveValue(selected);
  const id = await page.locator('#rm-person').inputValue();
  const proofs = doc.preuves.filter(
    (r) =>
      r.publication <= selected &&
      Date.parse(selected) - Date.parse(r.fin) < 30 * 86400000,
  );
  const rows = proofs.flatMap((r) => r.resultats.filter((s) => s.id === id));
  await expect(page.locator('#rm-total')).toContainText(rows.length + ' test');
  await expect(page.locator('#rm-max')).toContainText('Maximum');
  for (const [key, state] of [
    ['yes', true],
    ['no', false],
    ['unresolved', null],
  ] as const) {
    await expect(page.locator('#rm-' + key)).toHaveText(
      String(rows.filter((s) => s.qualifie === state).length),
    );
  }
  await from.fill(selected);
  await expect(page.locator('#rm-delta')).toContainText('mêmes tests');
  const link = await page.locator('#rm-permalink').getAttribute('href');
  expect(link).toContain('edition=' + doc.sourceCommit);
  await page.goto(link!);
  await expect(from).toHaveValue(selected);
  await expect(to).toHaveValue(selected);
  await page.locator('#rm-context').press('Space');
  await expect(page.locator('#rm-facts')).toBeHidden();
  await expect(page.locator('#rm-events')).toHaveAttribute('d', '');
  await page.locator('#rm-context').press('Space');
  await expect(page.locator('#rm-facts')).toBeVisible();
  await page.locator('#rm-last').press('Enter');
  await expect(to).toHaveValue(doc.asOf);
  const play = page.locator('#rm-play');
  await play.press('Enter');
  await expect(play).toHaveText('Pause');
  await expect(to).not.toHaveValue(doc.asOf);
  const firstFrame = await to.inputValue();
  await expect(to).not.toHaveValue(firstFrame);
  const frame = await page.evaluate(() => {
    const text = (id: string) =>
      document.getElementById('rm-' + id)!.textContent!;
    return {
      date: text('to-label'),
      cursor: text('day'),
      total: parseInt(text('total'), 10),
      sum:
        Number(text('yes')) + Number(text('no')) + Number(text('unresolved')),
      table: Number(
        document.querySelector('#rm-panel tbody tr:nth-child(4) td:last-child')!
          .textContent,
      ),
    };
  });
  expect(frame.cursor).toBe(frame.date);
  expect(frame.sum).toBe(frame.total);
  expect(frame.table).toBe(frame.total);
  await play.press('Enter');
  await expect(play).toHaveText('Rejouer');
  expect(errors).toEqual([]);
});
test('Un lien de constat ouvre les bonnes preuves au clavier, sans débordement', async ({
  page,
}) => {
  const doc: Memory = await (await page.request.get(path)).json();
  const event = doc.journal.find((j) => j.type === 'bascule')!;
  expect(event).toBeTruthy();
  await page.goto(event.url);
  const item = page.locator('#' + event.id);
  await expect(item.locator('summary')).toBeFocused();
  await expect(item.locator('li')).toHaveCount(event.preuves.length);
  await expect(page.locator('#rm-person')).toHaveValue(event.candidat);
  await expect(page.locator('#rm-to')).toHaveValue(event.date);
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  await page.locator('#rm-filter').selectOption('confirmation');
  await expect(page.locator('#rm-journal [data-type="bascule"]')).toHaveCount(
    0,
  );
  await page.locator('#rm-filter').selectOption('bascule');
  await expect(item).toBeVisible();
  const other = doc.journal.find((j) => j.candidat !== event.candidat)!;
  await page.locator('#rm-person').selectOption(other.candidat);
  await expect(item).toHaveCount(0);
  await expect(page).not.toHaveURL(/ref=/);
});
test('Une référence absente ou une édition différente ne rejoue jamais la sélection courante', async ({
  page,
}) => {
  await page.goto(home + '#ref=mem-inconnu');
  await expect(page.locator('#rm-notice')).toContainText(
    'sélection n’est pas disponible',
  );
  await expect(page.locator('#rm-panel')).toBeHidden();
  await expect(page.locator('#rm-default')).toBeHidden();
  await page.goto(home + '#edition=' + '0'.repeat(40));
  await expect(page.locator('#rm-notice')).toContainText('autre édition');
  await expect(page.locator('#rm-panel')).toBeHidden();
  await page.goto(home);
  await expect(page.locator('#rm-panel')).toBeVisible();
});
test('Une réponse de données altérée ne remplit aucun contrôle', async ({
  page,
}) => {
  await page.route('**' + path, (r) =>
    r.fulfill({ json: { candidats: [{ id: 'a', nom: 'Autre' }] } }),
  );
  await page.goto(home);
  await expect(page.locator('#rm-notice')).toContainText(
    'indisponibles pour cette édition',
  );
  await expect(page.locator('#rm-panel')).toBeHidden();
});
test.describe('Mémoire sans JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('Le jour de référence, les sources et la méthode restent lisibles', async ({
    page,
  }) => {
    await page.goto(home);
    await expect(page.locator('#rm-default h2')).toContainText(
      'Reconstitution au',
    );
    await expect(page.locator('#rm-controls')).toBeHidden();
    await page.locator('#rm-default summary').press('Enter');
    await expect(page.locator('#rm-default a').first()).toBeVisible();
    await expect(
      page.locator('#rm footer a[href="' + path + '"]'),
    ).toBeVisible();
  });
});
