import { expect, test } from '@playwright/test';

const key = 'polradar.radar.visite.v1';
const savedRules = 'polradar.radar.alertes.v1';
test('Radar à 320 px, bilan local au clavier, bilan périmé, retour et effacement', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.goto('/radar/');
  const shortcut = page.locator('#ouvrir-bilan');
  const panel = page.locator('#bilan-radar');
  await expect(shortcut).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).toBeHidden();
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  expect(requests.some((url) => url.includes('/api/radar/explorer.json'))).toBe(
    false,
  );
  await page.evaluate(
    (k) =>
      localStorage.setItem(
        k,
        JSON.stringify([
          {
            rule: {
              kind: 'claim',
              a: 'attal',
              frequency: 'toujours',
              days: 30,
            },
            seen: 'initial',
          },
        ]),
      ),
    savedRules,
  );
  await shortcut.press('Enter');
  const input = panel.getByRole('searchbox');
  await input.fill('Attal');
  await input.press('Enter');
  const attal = panel.getByLabel('Gabriel Attal', { exact: true });
  await expect(attal).toBeFocused();
  await attal.press('Space');
  await panel.getByRole('button', { name: 'Activer le suivi' }).press('Enter');
  await expect(panel).toContainText('Repère enregistré');
  expect(requests.some((url) => url.toLowerCase().includes('attal'))).toBe(
    false,
  );
  await panel.getByRole('button', { name: 'Fermer' }).press('Enter');
  await expect(shortcut).toBeFocused();

  // Simulate an older edition, including the opposite verdict for the rule.
  await page.evaluate((k) => {
    const ref = JSON.parse(localStorage.getItem(k)!);
    ref.rows = [];
    ref.signals = [];
    ref.alerts[0][1] = ref.alerts[0][1] === 'verified' ? 'refuted' : 'verified';
    localStorage.setItem(k, JSON.stringify(ref));
  }, key);
  await page.reload();
  await expect(shortcut).toHaveText('Voir les changements');
  await shortcut.press('Enter');
  await expect(panel).toContainText('1 alerte à relire');
  await expect(panel).toContainText('Gabriel Attal');
  await expect(panel.locator('.rv-lines details a').first()).toHaveAttribute(
    'href',
    /vue=alertes.*regle=claim/,
  );
  await expect(panel).toContainText(/nouvelle[s]? enquête/);
  expect(
    await page.evaluate(
      (k) => JSON.parse(localStorage.getItem(k)!)[0].seen,
      savedRules,
    ),
  ).toBe('initial');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await panel.locator('.rv-lines details a').first().press('Enter');
  await expect(page.locator('#ra-regle')).toHaveValue('claim');
  await page.goBack();
  if (await panel.isHidden()) await shortcut.press('Enter');
  await panel.getByText('Modifier mon suivi', { exact: true }).press('Enter');
  await panel
    .getByRole('button', { name: 'Effacer mon suivi du Radar' })
    .press('Enter');
  await expect(panel).toContainText('désactivé');
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
});

test('Radar, une lecture impossible ne détruit pas le dernier repère', async ({
  page,
}) => {
  const previous = JSON.stringify({
    version: 1,
    at: 1,
    day: '2026-01-01',
    rows: [],
    alerts: [],
    signals: [],
    selection: [],
  });
  await page.addInitScript(
    ({ key, previous }) => localStorage.setItem(key, previous),
    { key, previous },
  );
  await page.route('**/api/radar/signaux.json', (route) =>
    route.fulfill({ json: { version: 1, signals: [] } }),
  );
  await page.goto('/radar/');
  await page.locator('#ouvrir-bilan').press('Enter');
  await expect(page.locator('#bilan-radar')).toContainText(
    'Bilan indisponible',
  );
  expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe(
    previous,
  );
  await expect(page.locator('.rb-table')).toBeVisible();
});
test('Radar, stockage refusé et question traitée en local', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (req) => requests.push(req.url()));
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Refusé', 'SecurityError');
      },
    }),
  );
  await page.goto('/radar/');
  await page.locator('#ouvrir-bilan').press('Enter');
  await expect(page.locator('#bilan-radar')).toContainText(
    'Bilan indisponible',
  );
  await expect(page.locator('.rb-log')).toBeVisible();
  const question = page.locator('#radar-question');
  await question.fill('Mélenchon est toujours devant Lisnard ?');
  await question.press('Enter');
  await expect(page).toHaveURL(
    /\/radar\/verifier\/#candidat=melenchon&adversaire=lisnard&frequence=toujours&jours=30/,
  );
  expect(
    requests.some((url) => url.includes('?q=') || url.includes('toujours')),
  ).toBe(false);
});

test('Les quatre accès du Radar restent navigables sans JavaScript', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 760 },
  });
  try {
    await page.goto('/radar/');
    expect(
      await page
        .locator('nav.intentions a')
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('href'))),
    ).toEqual([
      '/radar/comprendre/#vue=mouvements',
      '/radar/analyses/#vue=face',
      '/radar/verifier/',
      '/suivi/',
    ]);
    await expect(page.locator('#bilan-radar')).toBeHidden();
    await expect(page.locator('.rb-table')).toBeVisible();
  } finally {
    await page.close();
  }
});
