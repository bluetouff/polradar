import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const route = '/radar/verifier/';
async function dossier(page: Page) {
  await page.locator('.rp-dossier summary').press('Enter');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Dossier JSON', exact: true }).click();
  const { empreinte, donnees } = JSON.parse(
    await readFile(await (await download).path(), 'utf8'),
  );
  expect(
    createHash('sha256').update(JSON.stringify(donnees)).digest('hex'),
  ).toBe(empreinte);
  expect(donnees.mcp.name).toBe('radar_watch');
  expect(donnees.mcp.arguments).toMatchObject({
    mode: 'synthese',
    vue: 'affirmation',
    expectedRevision: donnees.edition,
  });
  expect(donnees.url).toBe(
    'https://polradar.fr' +
      route +
      new URL(page.url()).hash +
      '&edition=' +
      donnees.edition,
  );
  await expect(page.locator('#rv-resultat h2')).toHaveText(donnees.titre);
  for (const piece of donnees.observations) {
    expect(piece.source).toMatch(/^https:\/\//);
    expect(piece.questionnaire).toMatch(/^https:\/\/.+#page=\d+$/);
    expect(piece.question).toBeTruthy();
  }
  return donnees;
}

test('Depuis la recherche du Radar, changer la présence conserve la période et le sens des contre-exemples', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.goto('/radar/');
  const input = page.locator('#radar-question');
  await input.fill(
    'Mélenchon est toujours qualifié lorsque Philippe est absent.',
  );
  await input.press('Enter');
  await expect(page).toHaveURL(
    /\/radar\/verifier\/#candidat=melenchon&frequence=toujours&jours=30&pivot=philippe&presence=sans$/,
  );
  await expect(page.locator('.rv-comparison[aria-pressed=true]')).toContainText(
    'Sans Édouard Philippe',
  );
  const d = await dossier(page);
  expect(d.mcp.arguments).toMatchObject({
    candidat: 'melenchon',
    pivot: 'philippe',
    famille: 'sans',
    jours: 30,
    frequence: 'toujours',
  });
  expect(d.analyse.resume.non).toBe(
    d.observations.filter((o: { etat: string }) => o.etat === 'non').length,
  );
  for (const o of d.observations) {
    expect(o.liste).toContain('melenchon');
    expect(o.liste).not.toContain('philippe');
  }
  await page
    .getByRole('button', { name: /^Avec Édouard Philippe/ })
    .press('Enter');
  await expect(page.locator('#rv-resultat')).toBeFocused();
  await expect(page).toHaveURL(/jours=30&pivot=philippe&presence=avec$/);
  const avec = await dossier(page);
  expect(avec.mcp.arguments.famille).toBe('avec');
  for (const o of avec.observations) expect(o.liste).toContain('philippe');
  await page.goBack();
  await expect(page.locator('#rv-presence')).toHaveValue('sans');
  expect(requests.some((r) => /lorsque|toujours|\?q=/.test(r))).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

for (const [phrase, id] of [
  ['Lisnard progresse depuis trois semaines', 'progression-lisnard-21'],
  ['Tous les instituts donnent le même candidat deuxième', 'deuxieme-30'],
]) {
  test(
    'Les témoins visibles et la référence MCP concordent pour « ' +
      phrase +
      ' »',
    async ({ page, request }) => {
      await page.setViewportSize({ width: 390, height: 900 });
      const index = await (
        await request.get('/api/radar/verifier.json')
      ).json();
      const expected = index.questions.find((q: { id: string }) => q.id === id);
      await page.goto(route);
      const input = page.locator('#rv-saisie');
      await input.fill(phrase);
      await input.press('Enter');
      await expect(page.locator('#rv-resultat')).toBeFocused();
      await expect(page.locator('.rv-state')).toHaveAttribute(
        'data-verdict',
        expected.verdict,
      );
      const d = await dossier(page);
      expect(d.mcp.arguments.ref).toBe(id);
      expect(d.methode).toBe(expected.methode);
      expect(d.url).toBe(expected.url);
      expect(d.conclusion).toContain(expected.conclusion);
      expect(d.limites).toEqual(expected.limites);
      expect(d.observations.map((o: { id: string }) => o.id)).toEqual(
        expected.preuves,
      );
      if (d.observations.length) {
        await page.locator('.rv-observations > summary').first().press('Enter');
        await page.locator('.rv-item summary').first().press('Enter');
        await expect(page.locator('.rv-more a').first()).toHaveAttribute(
          'href',
          /^https:\/\//,
        );
      }
      if (id.startsWith('progression')) {
        await page
          .locator('.rv-comparison')
          .filter({ hasText: '90 jours' })
          .press('Enter');
        await expect(page).toHaveURL(
          /#lecture=progression&candidat=lisnard&jours=90$/,
        );
        const wide = await dossier(page);
        expect(wide.mcp.arguments.ref).toBe('progression-lisnard-90');
        await expect(page.locator('.rv-waves li')).toHaveCount(
          wide.analyse.paires.length,
        );
        const references = new Map(
          wide.observations.map((o: { id: string; source: string }) => [
            o.id,
            o.source,
          ]),
        );
        for (const [i, pair] of wide.analyse.paires.entries()) {
          const links = page.locator('.rv-waves li').nth(i).locator('a');
          expect(
            await links.evaluateAll((nodes) =>
              nodes.map((n) => n.getAttribute('href')),
            ),
          ).toEqual([references.get(pair.avant), references.get(pair.apres)]);
        }
      } else {
        await expect(page.locator('.rv-place .rv-marks > span')).toHaveCount(
          d.observations.length,
        );
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(390);
    },
  );
}

test('Une restriction non prise en charge ne laisse aucun verdict et le formulaire permet de préciser la demande', async ({
  page,
}) => {
  await page.goto(route + '#lecture=progression&candidat=lisnard&jours=21');
  await expect(page.locator('#rv-jours')).toHaveValue('21');
  const input = page.locator('#rv-saisie');
  await input.fill('Lisnard progresse depuis trois semaines chez Ifop');
  await input.press('Enter');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('.rv-state')).toHaveCount(0);
  await page.locator('#rv-type').selectOption('rang');
  await expect(page.locator('#rv-jours')).toHaveValue('30');
  await page.locator('#rv-presence').selectOption('sans');
  await expect(page.locator('#rv-pivot option[value=lisnard]')).toBeDisabled();
  await page.locator('#rv-pivot').selectOption('philippe');
  await page
    .getByRole('button', { name: 'Vérifier ces listes' })
    .press('Enter');
  await expect(page).toHaveURL(/pivot=philippe&presence=sans$/);
  await expect(input).not.toHaveAttribute('aria-invalid', 'true');
  await page.goto(
    route + '#lecture=deuxieme&jours=30&edition=' + '0'.repeat(40),
  );
  await expect(page.locator('#rv-error')).toContainText('autre édition');
  await expect(page.locator('.rv-state')).toHaveCount(0);
});
