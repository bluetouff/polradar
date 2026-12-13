import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { switchPairs, switchView } from '../../src/lib/radar/switch.mjs';

test('La deuxième place reste lisible et ses liens rouvrent les scores vérifiés', async ({
  page,
  request,
}) => {
  const doc = await (await request.get('/api/radar/comprendre.json')).json();
  const pairs = switchPairs(doc);
  const panel = page.locator('#deuxieme');
  const tabs = panel.locator('.rsw-tabs a');
  await page.goto('/radar/#deuxieme');
  if (!pairs.length) {
    await expect(panel).toContainText('Aucun trio de tête comparable');
    await expect(tabs).toHaveCount(0);
    return;
  }
  const current = switchView(doc, pairs, pairs[0]);
  await expect(tabs).toHaveCount(current.alternatives.length);
  for (const width of [320, 390, 768, 944, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await expect(panel).toBeVisible();
    expect(
      await panel.evaluate((n) => n.scrollWidth - n.clientWidth),
    ).toBeLessThanOrEqual(1);
    const offsets = await panel.evaluate((n) => {
      const nodes = n.querySelectorAll('ol');
      const paths = n.querySelectorAll<SVGPathElement>(
        '.rsw-track path:not(:nth-child(3))',
      );
      return Array.from(paths, (path, i) => {
        const pt = path
          .getPointAtLength(path.getTotalLength())
          .matrixTransform(path.getScreenCTM()!);
        const name = nodes[0].children[i].querySelector('b')!.title;
        const target = Array.from(nodes[1].children).find(
          (li) => li.querySelector('b')!.title === name,
        )!;
        const box = target.getBoundingClientRect();
        return Math.abs(pt.y - box.y - box.height / 2);
      });
    });
    expect(Math.max(...offsets)).toBeLessThan(1.5);
  }
  const choice = tabs.last();
  const href = await choice.getAttribute('href');
  await choice.press('Enter');
  await expect(choice).toHaveAttribute('aria-current', 'true');
  await expect(choice).toBeFocused();
  await expect(page).toHaveURL((url) => url.pathname + url.hash === href);
  const proof = await panel.locator('[data-proof]').getAttribute('href');
  const scores = await panel.locator('ol strong').allTextContents();
  const sources = await panel
    .locator('.rsw-head a')
    .evaluateAll((all) => all.map((a) => a.getAttribute('href')));
  await page.reload();
  await expect(panel.locator('[data-proof]')).toHaveAttribute('href', proof!);
  await expect(panel.locator('ol strong')).toHaveText(scores);
  await panel.locator('[data-share]').press('Enter');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Dossier JSON' }).click();
  const saved = JSON.parse(
    await readFile(await (await download).path(), 'utf8'),
  );
  const d = saved.donnees;
  expect(saved.empreinte).toBe(
    createHash('sha256').update(JSON.stringify(d)).digest('hex'),
  );
  expect(d.url).toBe('https://polradar.fr' + href);
  expect(d.mcp.arguments).toMatchObject({
    expectedRevision: doc.sourceCommit,
    ref: d.analyse.id,
    mode: 'comprendre',
    vue: 'comparaisons',
  });
  expect(d.observations.map((p: { source: string }) => p.source)).toEqual(
    sources,
  );
  await panel.locator('[data-more]').press('Enter');
  await expect(panel.locator('select')).toBeFocused();
  await expect(panel.locator('option')).toHaveCount(pairs.length);
  await panel.locator('select').selectOption(pairs[0].id);
  await panel
    .getByRole('link', { name: 'Afficher la comparaison' })
    .press('Enter');
  await expect(panel.locator('[data-proof]')).toHaveAttribute(
    'href',
    current.ref,
  );
  await expect(panel.locator('.rsw-comment')).toHaveText(current.conclusion);
});
test('Une sélection périmée ou inconnue ne substitue jamais le cas par défaut', async ({
  page,
}) => {
  const scope = page.locator('#deuxieme');
  await page.goto(
    '/radar/#bascule=reg-' + 'a'.repeat(24) + '&edition=' + 'e'.repeat(40),
  );
  await expect(scope.getByRole('status')).toContainText('autre édition');
  await expect(scope.locator('.rsw-track')).not.toBeVisible();
  await page.goto('/radar/#bascule=invalid');
  await expect(scope.getByRole('status')).toContainText('pas disponible');
  await expect(scope.locator('.rsw-track')).not.toBeVisible();
});
test('Le graphique initial et les deux sources sont accessibles sans script', async ({
  browser,
  request,
}) => {
  const doc = await (await request.get('/api/radar/comprendre.json')).json();
  const pairs = switchPairs(doc);
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 320, height: 820 },
  });
  await page.goto('/radar/#deuxieme');
  const panel = page.locator('#deuxieme');
  if (pairs.length) {
    for (const [i, s] of [pairs[0].a, pairs[0].b].entries()) {
      await expect(panel.locator('.rsw-head a').nth(i)).toHaveAttribute(
        'href',
        s.proof.source,
      );
      await expect(panel.locator('ol').nth(i).locator('li')).toHaveCount(3);
    }
  } else await expect(panel).toContainText('Aucun trio');
  await page.close();
});
