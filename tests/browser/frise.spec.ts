import { test, expect } from '@playwright/test';
const fil = '/radar/changements/';
const ref = 'cite-duel-20261215';
const exception = ref + '-jour-2026-12-01';

test('La frise se lit au clavier et sans script sur petit écran', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    baseURL,
    viewport: { width: 320, height: 900 },
  });
  try {
    const p = await context.newPage();
    await p.goto(fil);
    await expect(p.locator('.fd-plot label')).toHaveCount(5);
    const lecture = p.locator('.fd-bilan:visible');
    await expect(lecture).toContainText('35 sur 36');
    await expect(lecture.locator('a')).toHaveAttribute('href', /#page=16$/);
    await p.locator('.fd-plot input:checked').focus();
    await p.keyboard.press('ArrowLeft');
    await expect(lecture).toContainText('32 sur 32');
    await p.keyboard.press('ArrowRight');
    await p.keyboard.press('ArrowRight');
    await expect(lecture).toContainText('43 sur 45');
    await p.locator('#' + exception + ' summary').press('Enter');
    await expect(p.locator('#' + exception + ' .fil-contenu')).toContainText(
      'Ifop',
    );
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await context.close();
  }
});
test('Chaque repère conserve sa date, son lien et ses pièces. Les filtres restent locaux', async ({
  page,
}) => {
  await page.goto(fil + '#' + exception);
  const data = await (await page.request.get('/api/changements.json')).json();
  const row = page.locator('#' + exception);
  await expect(row).toHaveAttribute('open', '');
  const ids = await page
    .locator('.fil-date details')
    .evaluateAll((xs) => xs.map((x) => x.id));
  expect(data.sujets.length).toBeGreaterThanOrEqual(12);
  expect(ids).toEqual(data.evenements.map((e: { id: string }) => e.id));
  const api = data.evenements.find((e: { id: string }) => e.id === exception);
  expect(api.pieces[0].url).toMatch(/#page=16$/);
  expect(api.niveau).toBe('verifier');
  const reads: string[] = [];
  page.on('request', (r) => reads.push(r.url()));
  await page.locator('select[name=ref]').selectOption(ref);
  await page.locator('input[name=priorite]').check();
  await expect(row).toBeVisible();
  await page.locator('select[name=cause]').selectOption('vote');
  await expect(page.locator('.fil output')).toContainText('Aucun');
  await page.getByRole('button', { name: 'Tout afficher' }).click();
  await expect(page.locator('.fil-date details:visible')).toHaveCount(
    ids.length,
  );
  expect(
    reads.filter((r) => r.includes('ref=') || r.includes('cause=')),
  ).toEqual([]);
});
test('La vérification permet de reprendre une formulation réservée, jamais une formule indécidable', async ({
  page,
}) => {
  await page.goto('/radar/citations/' + ref + '/#verification');
  await expect(page.locator('#verification')).toHaveAttribute('open', '');
  const { citations } = await (
    await page.request.get('/api/radar/citations.json')
  ).json();
  const duel = citations.find((c: { ref: string }) => c.ref === ref);
  const bloc = page.locator('#verification');
  await expect(bloc).toContainText(duel.actuel.conclusion);
  if (duel.rectification || duel.actuel.verdict === 'indetermine') {
    await expect(bloc).toContainText('Impossible de trancher');
    if (duel.rectification)
      await expect(bloc).toContainText('Reprise suspendue');
    await expect(bloc.locator('textarea, [data-copier-phrase]')).toHaveCount(0);
  } else {
    const phrase = await page.locator('#texte-verifie').inputValue();
    expect(phrase).toContain('premier tour');
    expect(phrase).toContain('30 jours');
    expect(phrase).toContain('probabilité');
  }
  await page.goto('/questions-suivies/melenchon-autonomie/#verification');
  await expect(page.locator('#verification')).toContainText(
    'Impossible de trancher',
  );
  await expect(page.locator('#verification textarea')).toHaveCount(0);
});
test('Aucune perte de texte à 320, 390, 768 ou 1280 pixels', async ({
  page,
}) => {
  await page.goto(fil + '#' + exception);
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const debordements = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          '.fd-plot label,.fd-bilan,.fil-date summary,.fil-ecart>div,.fil form',
        ),
      ]
        .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
        .map((el) => el.className),
    );
    expect(debordements).toEqual([]);
  }
});

test('Une paire vérifiable et les deux seuils restent lisibles sans script', async ({
  browser,
  baseURL,
}) => {
  const contexte = await browser.newContext({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 900 },
  });
  try {
    const p = await contexte.newPage();
    const ref = 'cite-progression-20261215';
    await p.goto(`/radar/citations/${ref}/`);
    const response = await p.request.get('/api/radar/citations.json');
    expect(response.ok()).toBe(true);
    const { citations } = await response.json();
    const progression = citations.find((c: { ref: string }) => c.ref === ref);
    const total = progression.actuel.paires.length;
    expect(total).toBeGreaterThan(1);
    const bloc = p.locator('#verification');
    await bloc.locator(':scope > summary').press('Enter');
    await expect(
      bloc.getByText(new RegExp(`Paire 1 sur ${total} .*Mêmes candidatures`)),
    ).toBeVisible();
    const suite = bloc.locator('details');
    await suite.locator('summary').press('Enter');
    const derniere = suite.getByText(
      new RegExp(`Paire ${Math.min(total, 12)} sur ${total} ·`),
    );
    await expect(derniere).toHaveCount(2);
    await expect(derniere.last()).toBeVisible();
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
    await p.goto('/questions-suivies/melenchon-autonomie/');
    await bloc.locator(':scope > summary').press('Enter');
    await expect(bloc.getByText(/1 063 euros/)).toBeVisible();
    await expect(
      bloc.getByText(/1 337 euros par mois pour une personne seule/),
    ).toBeVisible();
    await expect(bloc.locator('textarea')).toHaveCount(0);
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    await contexte.close();
  }
});
