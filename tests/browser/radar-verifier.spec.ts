import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const route = '/radar/verifier/';
async function exportFile(page: Page, name: string) {
  const event = page.waitForEvent('download');
  await page.getByRole('button', { name, exact: true }).click();
  const file = await event;
  return readFile(await file.path(), 'utf8');
}
test('Vérifier sur mobile, consulter une pièce et reproduire le dossier sans transmettre la phrase', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 900 });
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.goto(route);
  const q = page.locator('#rv-saisie');
  await q.fill(
    'Est-ce que Mélenchon est toujours devant Lisnard sur les 30 derniers jours ?',
  );
  await q.press('Enter');
  await expect(page.locator('#rv-resultat')).toBeFocused();
  await expect(page).toHaveURL(
    /#candidat=melenchon&adversaire=lisnard&frequence=toujours&jours=30$/,
  );
  const exportBtn = page.getByRole('button', { name: 'Citer ou exporter' });
  if (await page.locator('.rv-item').count()) {
    await page.locator('.rv-item summary').first().press('Enter');
    await expect(page.locator('.rv-more a').first()).toHaveAttribute(
      'href',
      /^https:\/\//,
    );
    await exportBtn.press('Enter');
  } else await page.locator('.rp-dossier summary').click();
  const json = JSON.parse(await exportFile(page, 'Dossier JSON'));
  const d = json.donnees;
  expect(d.mcp.arguments).toMatchObject({
    mode: 'affirmation',
    frequence: 'toujours',
    candidat: 'melenchon',
    adversaire: 'lisnard',
    jours: 30,
    expectedRevision: d.edition,
  });
  expect(json.empreinte).toBe(
    createHash('sha256').update(JSON.stringify(d)).digest('hex'),
  );
  expect(d.analyse.total).toBe(d.observations.length);
  expect(d.analyse.resume.non).toBe(
    d.observations.filter((x: { etat: string }) => x.etat === 'non').length,
  );
  const csv = await exportFile(page, 'Tableau CSV');
  expect(csv).toContain('"Édition"');
  expect(csv).toContain('"Institut"');
  const html = await exportFile(page, 'Page hors ligne');
  expect(html).toContain('Content-Security-Policy');
  expect(html).toContain(json.empreinte);
  expect(html).not.toContain('<script');
  const image = await exportFile(page, 'Graphique SVG');
  expect(image).toContain('viewBox="0 0 960 ');
  expect(image).not.toContain('foreignObject');
  const offline = await page.context().newPage();
  try {
    await offline.setViewportSize({ width: 320, height: 800 });
    await offline.goto(
      'data:text/html;charset=utf-8,' + encodeURIComponent(html),
    );
    await expect(offline.locator('body')).toHaveCSS('color', 'rgb(23, 55, 70)');
    expect(
      await offline.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await offline.goto(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(image),
    );
    expect(
      await offline.evaluate(() => {
        const bounds = document.querySelector('svg')!.viewBox.baseVal;
        const boxes = Array.from(document.querySelectorAll('text'), (t) =>
          t.getBBox(),
        );
        return boxes.filter(
          (b, i) =>
            b.x < 0 ||
            b.y < 0 ||
            b.x + b.width > bounds.width ||
            b.y + b.height > bounds.height ||
            boxes.some(
              (o, j) =>
                i !== j && b.y === o.y && b.x < o.x && b.x + b.width >= o.x,
            ),
        );
      }),
    ).toEqual([]);
  } finally {
    await offline.close();
  }
  await page
    .getByRole('link', { name: 'Voir la méthode et les formats' })
    .click();
  await expect(page.locator('#methode summary')).toBeFocused();
  await expect(page.locator('#rv-resultat h2')).toHaveText(d.titre);
  expect(new URL(page.url()).hash).toContain('frequence=toujours');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBe(0);
  expect(
    requests.some((r) => r.includes('toujours') || r.includes('Lisnard')),
  ).toBe(false);
  const url = new URL(d.url);
  await page.goto(url.pathname + url.hash);
  await expect(page.locator('#rv-resultat h2')).toHaveText(d.titre);
  await page.goto(route + url.hash.replace(d.edition, '0'.repeat(40)));
  await expect(page.locator('#rv-error')).toContainText('autre édition');
  await expect(page.locator('.rv-state')).toHaveCount(0);
  await page.getByRole('link', { name: /Relancer sur les données/ }).click();
  await expect(page.locator('.rv-state')).toHaveCount(1);
});

test('Le vérificateur garde une sélection explicite, refuse les qualificatifs inconnus et revient en arrière', async ({
  page,
}) => {
  await page.goto(route + '#candidat=lepen&frequence=jamais&jours=90');
  await expect(page.locator('#rv-resultat h2')).toContainText('jamais');
  const q = page.locator('#rv-saisie');
  await q.fill('Le Pen est toujours devant Lisnard dans la Loire');
  await q.press('Enter');
  await expect(page.locator('#rv-error')).toContainText('Phrase non reconnue');
  await expect(page.locator('.rv-state')).toHaveCount(0);
  await page.locator('#rv-a').selectOption('lisnard');
  await page.locator('#rv-type').selectOption('duo');
  await page.locator('#rv-b').selectOption('lepen');
  await page.locator('#rv-freq').selectOption('parfois');
  await page.locator('#rv-jours').selectOption('7');
  await page.getByRole('button', { name: 'Vérifier ces listes' }).click();
  await expect(page.locator('#rv-resultat h2')).toContainText(
    'au moins une fois',
  );
  await page.goBack();
  await expect(page.locator('#rv-resultat h2')).toContainText('jamais');
  await page.goto(route + '#candidat=lepen&candidat=lisnard');
  await expect(page.locator('#rv-error')).toContainText('introuvable');
  await expect(page.locator('.rv-state')).toHaveCount(0);
});

test('Une édition divergente du questionnaire interdit un verdict', async ({
  page,
}) => {
  await page.route('**/api/radar/analyses.json', (r) =>
    r.fulfill({ json: { methods: [] } }),
  );
  await page.goto(route + '#candidat=lisnard');
  await expect(page.locator('#rv-error')).toContainText('indisponible');
  await expect(page.locator('#rv-apercu > summary')).toBeVisible();
  await expect(page.locator('#rv-apercu h2')).toBeHidden();
  await expect(page.locator('#rv-error a')).toHaveAttribute(
    'href',
    '/radar/enquetes/',
  );
  await expect(page.locator('.rv-state')).toHaveCount(0);
});

test('Une sélection partagée attend les données vérifiées avant d’afficher un verdict', async ({
  page,
}) => {
  let resume: () => void = () => {};
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route('**/api/radar/explorer.json', async (route) => {
    await wait;
    await route.continue();
  });
  try {
    await page.goto(route + '#candidat=lepen&frequence=jamais&jours=90');
    await expect(page.locator('#rv-attente')).toBeVisible();
    await expect(page.locator('#rv-apercu h2')).toBeHidden();
    await expect(page.locator('#rv-resultat')).toBeEmpty();
  } finally {
    resume();
  }
  await expect(page.locator('#rv-resultat h2')).toContainText('jamais');
  await expect(page.locator('#rv-attente')).toBeHidden();
  await expect(page.locator('#rv-apercu')).toBeHidden();
});

test('Sans script la sélection du lien reste distincte de l’exemple', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 720 },
  });
  try {
    await page.goto(route + '#candidat=lepen');
    await expect(page.locator('#rv-statique')).toBeVisible();
    await expect(page.locator('#rv-statique a')).toHaveAttribute(
      'href',
      '/radar/enquetes/',
    );
    await expect(page.locator('#rv-apercu h2')).toBeHidden();
    await page.locator('#rv-apercu summary').press('Enter');
    await expect(page.locator('#rv-apercu h2')).toContainText('Mélenchon');
    await expect(page.locator('#rv-resultat')).toBeEmpty();
    await expect(page.locator('#rv-form')).toBeHidden();
    await expect(page.locator('#methode summary')).toBeVisible();
  } finally {
    await page.close();
  }
});

test('Le dossier des alertes sépare les pièces historiques des dernières vagues et borne la relecture', async ({
  page,
}) => {
  await page.goto(
    '/radar/analyses/#vue=alertes&regle=lead&a=melenchon&b=lisnard&minimum=2&jours=30&depuis=2026-12-01',
  );
  await page.locator('.rp-dossier summary').click();
  const { donnees: d } = JSON.parse(await exportFile(page, 'Dossier JSON'));
  expect(d.mcp.arguments).toMatchObject({
    mode: 'analyses',
    vue: 'alertes',
    regle: 'lead',
    depuis: '2026-12-01',
    expectedRevision: d.edition,
  });
  expect(d.analyse.actuel.methode).toBe('convergence-v2');
  for (const trigger of d.analyse.historique)
    expect(trigger.date >= '2026-12-01').toBe(true);
  const u = new URL(d.url);
  await page.goto(u.pathname + u.hash.replace(d.edition, 'a'.repeat(40)));
  await expect(page.locator('#ra-error')).toContainText('autre édition');
  await expect(page.locator('#ra-body .rp-dossier')).toHaveCount(0);
});
