import { test, expect } from '@playwright/test';

const pagePath = '/radar/comprendre/';
const dataPath = '/api/radar/comprendre.json';
type Proof = {
  id: string;
  enquete: string;
  liste: string[];
  dansFenetre: boolean;
  resultats: { id: string; qualifie: boolean | null }[];
};
type Link = {
  id: string;
  mode: string;
  etat: string;
};

test('Chaque enquête et chaque liste retenue pèsent une fois dans la stabilité', async ({
  page,
  request,
}) => {
  const doc = await (await request.get(dataPath)).json();
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto(pagePath + '#vue=configurations');
  await expect(page.locator('#rd-live')).toBeVisible();
  const id = await page.locator('#rd-person').inputValue();
  const rows: Proof[] = doc.preuves.filter(
    (p: Proof) => p.dansFenetre && p.liste.includes(id),
  );
  if (!rows.length) {
    await expect(page.locator('#rd-context')).toContainText('Aucun test');
    return;
  }
  const table = page.locator('.rd-stability');
  const selectors = [
    (p: Proof) => p.enquete,
    (p: Proof) => [...p.liste].sort().join('/'),
  ];
  for (const [i, key] of selectors.entries()) {
    const groups = new Map<string, Set<boolean | null>>();
    for (const p of rows) {
      const k = key(p);
      if (!groups.has(k)) groups.set(k, new Set());
      groups.get(k)!.add(p.resultats.find((r) => r.id === id)!.qualifie);
    }
    const counts = [0, 0, 0, 0];
    for (const values of groups.values())
      counts[
        values.has(true) && values.has(false)
          ? 1
          : values.has(null)
            ? 3
            : values.has(true)
              ? 0
              : 2
      ]++;
    await expect(table.locator('.rd-dots').nth(i).locator('span')).toHaveCount(
      groups.size,
    );
    await expect(
      table.locator('tbody td:nth-child(' + (i + 2) + ')'),
    ).toHaveText(counts.map(String));
  }
  await page.locator('#rd-context summary').press('Enter');
  await expect(page.locator('.rd-survey-links a')).toHaveCount(rows.length);
  const unique = page.locator('.rd-gap a[href*="famille=unique"]');
  if (
    doc.configurations.some(
      (r: { candidat: string; enquetes: number }) =>
        r.candidat === id && r.enquetes === 1,
    )
  ) {
    await page.locator('.rd-gaps > summary').press('Enter');
    await expect(unique).toHaveAttribute(
      'href',
      new RegExp('edition=' + doc.sourceCommit + '$'),
    );
    await unique.press('Enter');
    await expect(page.locator('#rd-family')).toHaveValue('unique');
    await expect(page.locator('#rd-status')).toBeFocused();
    await expect(page.locator('#rd-person')).toHaveValue(id);
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBe(0);
});
test('Les liens de méthode ouvrent la paire exacte et distinguent chaque rupture', async ({
  page,
  request,
}) => {
  const doc = await (await request.get(dataPath)).json();
  const pairs: Link[] = doc.comparaisons.filter((c: Link) =>
    ['vagues', 'sansSerie'].includes(c.mode),
  );
  await page.goto(pagePath + '#vue=mouvements&famille=evolution');
  await expect(page.locator('#rd-live')).toBeVisible();
  await expect(page.locator('.rd-lineage .rd-part')).toHaveCount(pairs.length);
  const broken = pairs.filter(
    (c) => c.mode !== 'vagues' || c.etat !== 'etablie',
  );
  await expect(page.locator('.rd-break .rd-part')).toHaveCount(broken.length);
  if (!pairs.length) return;
  const section = page
    .locator(broken.length ? '.rd-break details' : '.rd-chain details')
    .first();
  await section.locator('summary').press('Enter');
  const link = section.locator('a').first();
  const hash = new URLSearchParams((await link.getAttribute('href'))!.slice(1));
  expect(hash.get('edition')).toBe(doc.sourceCommit);
  expect(
    (broken.length ? broken : pairs).some((c) => c.id === hash.get('ref')),
  ).toBe(true);
  await link.press('Enter');
  await expect(page.locator('#rd-status')).toBeFocused();
  await expect(page.locator('#rd-results .rd-opening')).toHaveCount(1);
  await expect(page.locator('#rd-results .rd-methods')).toBeVisible();
});
