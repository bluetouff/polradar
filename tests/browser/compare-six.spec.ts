import { expect, test } from '@playwright/test';

const ids = [
  'lepen',
  'melenchon',
  'lisnard',
  'philippe',
  'glucksmann',
  'ruffin',
];
const candidateNames: Record<string, string> = {
  lepen: 'Marine Le Pen',
  melenchon: 'Jean-Luc Mélenchon',
  lisnard: 'David Lisnard',
  philippe: 'Édouard Philippe',
  glucksmann: 'Raphaël Glucksmann',
  ruffin: 'François Ruffin',
};
const question = 'climat-production-nucleaire';

test('la première comparaison à deux mène au passage versionné sans ouvrir les options', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Par où commencer' })
    .getByRole('link', { name: /Comparer les programmes/ })
    .click();
  const form = page.locator('#compare-form');
  const people = form.locator('.compare-person select:visible');
  const options = form.locator('#compare-advanced');
  await expect(people).toHaveCount(2);
  await expect(people.first()).toHaveValue('');
  await expect(people.last()).toHaveValue('');
  await expect(options).toHaveJSProperty('open', false);
  await expect(
    form.getByRole('combobox', { name: 'Sujet de la comparaison' }),
  ).toBeVisible();
  await expect(form.locator('#portrait-gallery')).toHaveJSProperty(
    'open',
    false,
  );
  await expect(
    form.getByRole('button', { name: 'Comparer', exact: true }),
  ).toBeInViewport();
  await expect(form.locator('#compare-archives')).toBeHidden();
  await expect(form.locator('.compare-order button:visible')).toHaveCount(0);

  await form.locator('#compare-question').selectOption(question);
  await people.first().selectOption('melenchon');
  await people.last().selectOption('lisnard');
  await form.getByRole('button', { name: 'Comparer', exact: true }).click();
  const result = page.getByRole('tabpanel', { name: 'Jean-Luc Mélenchon' });
  const proof = result
    .locator('h4 a[href^="/mesures/"][href*="#version-"]')
    .first();
  await expect(proof).toBeVisible();
  const href = (await proof.getAttribute('href'))!;
  await proof.click();
  await expect(page).toHaveURL(/\/mesures\/[^/]+\/#version-\d+$/);
  await expect(page.locator('#' + href.split('#')[1])).toBeVisible();
});

test('le comparateur conserve six candidatures, leur ordre et leur statut sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const cards = page.locator('.comparison-card');
  const people = page.locator('.compare-person select');
  const tablist = page.getByRole('tablist', { name: 'Candidats comparés' });
  const tabs = tablist.getByRole('tab');
  await page.goto(
    '/comparer/#comparaison?question=' +
      question +
      '&c=' +
      ids.slice(0, 3).join(','),
  );
  await expect(cards).toHaveCount(3);
  await expect(tabs).toHaveText(
    ids.slice(0, 3).map((id) => candidateNames[id]),
  );
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  for (let i = 3; i < ids.length; i++) {
    await page.getByRole('button', { name: 'Ajouter une candidature' }).click();
    await expect(people.nth(i)).toBeFocused();
    await people.nth(i).selectOption(ids[i]);
    await expect(cards).toHaveCount(i + 1);
  }
  await expect(tabs).toHaveText(ids.map((id) => candidateNames[id]));
  await expect(cards.last()).toContainText('Candidature retirée');
  expect(
    await tablist.evaluate((row) => row.scrollWidth > row.clientWidth),
  ).toBe(true);
  expect(
    await tabs.evaluateAll((items) => {
      const positions = items.map((item) => item.getBoundingClientRect().top);
      return Math.max(...positions) - Math.min(...positions);
    }),
  ).toBeLessThanOrEqual(1);
  await tabs.first().focus();
  await page.keyboard.press('End');
  await expect(tabs.last()).toBeFocused();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('tabpanel', { name: candidateNames.ruffin }),
  ).toBeVisible();
  await expect
    .poll(() =>
      tablist.evaluate((row) => {
        const active = row.querySelector('[aria-selected="true"]');
        if (!active) return false;
        const visible = row.getBoundingClientRect();
        const tab = active.getBoundingClientRect();
        return (
          row.scrollLeft > 0 &&
          tab.left >= visible.left - 1 &&
          tab.right <= visible.right + 1
        );
      }),
    )
    .toBe(true);

  await page.emulateMedia({ media: 'print' });
  await expect(tablist).toBeHidden();
  await expect(page.locator('.comparison-card:visible')).toHaveCount(6);
  await page.emulateMedia({ media: 'screen' });
  await tabs.first().click();
  await expect(
    page
      .getByRole('tabpanel', { name: candidateNames.lepen })
      .getByText('Complément ·', { exact: false })
      .first(),
  ).toBeVisible();
  const selected = [...ids.slice(0, -2), ids[5], ids[4]];
  await page.getByRole('button', { name: 'Remonter la candidature 6' }).focus();
  await page.keyboard.press('Enter');
  await expect(people.nth(4)).toBeFocused();
  await expect(cards.nth(4)).toHaveAttribute('id', 'comparaison-ruffin');
  await expect(tabs).toHaveText(selected.map((id) => candidateNames[id]));
  await page.locator('#compare-question-detail').click();
  await page.getByRole('link', { name: /Reprendre la comparaison/ }).click();
  await expect(cards).toHaveCount(6);
  const current = await cards.evaluateAll((nodes) =>
    nodes.map((n) => n.id.replace('comparaison-', '')),
  );
  expect(current).toEqual(selected);
  await expect(tabs).toHaveText(selected.map((id) => candidateNames[id]));
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.locator('.programme-tools summary').press('Enter');
  await page
    .getByRole('button', { name: 'Enregistrer la comparaison' })
    .click();
  await expect(page.locator('#comparison-feedback')).toContainText(
    'enregistrée dans Mon suivi',
  );
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en JSON' }).click();
  const stream = await (await waiting).createReadStream();
  const chunks: Buffer[] = [];
  for await (const part of stream!) chunks.push(Buffer.from(part));
  const exported = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(exported.candidates).toEqual(selected);
  expect(exported.sourceCommit).toMatch(/^[a-f0-9]{40}$/);
  expect(exported.coverage[4].withdrawnOn).toBe('2026-11-21');
  expect(exported.complements.length).toBeGreaterThan(0);
  expect(exported.versions.map(({ id }: { id: string }) => id)).toContain(
    'groupe-rn-accroitre-production-nucleaire-2025-v1',
  );
  await page.getByRole('button', { name: 'Retirer la candidature 5' }).click();
  await expect(cards).toHaveCount(5);
  await expect(cards.last()).toHaveAttribute('id', 'comparaison-glucksmann');
});

test('les onglets restent accessibles au toucher et au clavier pendant la lecture des propositions', async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 },
    hasTouch: true,
  });
  try {
    const page = await context.newPage();
    await page.goto(
      new URL('/comparer/?theme=retraites&c=lepen,lisnard', baseURL).href,
    );
    const tabs = page.getByRole('tablist', { name: 'Candidats comparés' });
    const names = [candidateNames.lepen, candidateNames.lisnard];
    const buttons = names.map((name) =>
      tabs.getByRole('tab', { name, exact: true }),
    );
    const panels = page.getByRole('tabpanel');
    const cards = page.locator('.comparison-card:visible');
    await expect(tabs.getByRole('tab')).toHaveText(names);

    const expectSelection = async (active: 0 | 1) => {
      await expect(buttons[active]).toHaveAttribute('aria-selected', 'true');
      await expect(buttons[1 - active]).toHaveAttribute(
        'aria-selected',
        'false',
      );
      await expect(panels).toHaveCount(1);
      await expect(
        page.getByRole('tabpanel', { name: names[active], exact: true }),
      ).toBeVisible();
      await expect(cards).toHaveCount(1);
    };

    await expectSelection(0);
    await tabs.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    const proposal = panels.getByRole('heading', { level: 4 }).nth(7);
    await proposal.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(
      before + 568,
    );
    await expect(tabs).toBeInViewport({ ratio: 0.9 });
    await buttons[1].tap();
    await expectSelection(1);

    await buttons[1].focus();
    for (const [key, active] of [
      ['ArrowLeft', 0],
      ['End', 1],
      ['Home', 0],
      ['ArrowRight', 1],
    ] as const) {
      await page.keyboard.press(key);
      await expect(buttons[active]).toBeFocused();
      await expectSelection(active);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);

    await page.emulateMedia({ media: 'print' });
    await expect(tabs).toBeHidden();
    await expect(cards).toHaveCount(2);

    await page.emulateMedia({ media: 'screen' });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(tabs).toBeHidden();
    await expect(cards).toHaveCount(2);
    const [left, right] = await cards.evaluateAll((nodes) =>
      nodes.map((node) => {
        const { x, y, width } = node.getBoundingClientRect();
        return { x, y, width };
      }),
    );
    expect(Math.abs(left.y - right.y)).toBeLessThanOrEqual(1);
    expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
  } finally {
    await context.close();
  }
});

test('un lien conserve deux candidatures valides et signale les identifiants rejetés', async ({
  page,
}) => {
  await page.goto('/comparer/?c=lepen,inconnu,lepen,lisnard');
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await expect(page.locator('#comparison-selection-note')).toBeVisible();
});

test('la recherche de candidatures accepte les accents et une faute puis applique un choix explicite', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto('/comparer/');
  const first = page.getByRole('button', { name: 'Chercher la candidature 1' });
  const second = page.getByRole('button', {
    name: 'Chercher la candidature 2',
  });
  const dialog = page.getByRole('dialog');
  const input = dialog.getByRole('searchbox', { name: 'Prénom ou nom' });
  const choices = dialog.getByRole('list').getByRole('button');
  const people = page.locator('.compare-person select');
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await first.focus();
  await page.keyboard.press('Enter');
  await expect(input).toBeFocused();
  await input.fill('melenchn');
  await expect(choices.first()).toHaveAccessibleName('Jean-Luc Mélenchon');
  await input.fill('melenchon jean');
  await expect(choices.first()).toHaveAccessibleName('Jean-Luc Mélenchon');
  await input.fill('Raphael');
  await expect(choices.first()).toHaveAccessibleName('Raphaël Glucksmann');
  await input.fill('glucskmann');
  await expect(choices.first()).toHaveAccessibleName('Raphaël Glucksmann');
  await expect(people.first()).toHaveValue('');
  expect(requests).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await input.press('ArrowDown');
  await expect(choices.first()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(people.first()).toBeFocused();
  await expect(people.first()).toHaveValue('glucksmann');

  await second.click();
  await input.fill('Glucksmann');
  await expect(dialog.getByRole('status')).toHaveText(
    'Aucune candidature trouvée',
  );
  await input.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(second).toBeFocused();
  await expect(people.nth(1)).toHaveValue('');

  await second.click();
  await input.fill('le pen');
  await dialog
    .getByRole('button', { name: 'Marine Le Pen', exact: true })
    .click();
  await expect(people.nth(1)).toHaveValue('lepen');
  await expect(page.locator('.comparison-card')).toHaveCount(2);
});

test('la comparaison anglaise montre les premiers résultats dès le premier écran mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/en/compare/');
  const results = page.locator('[data-compare-output]');
  await expect(results.locator('h2')).toBeInViewport();
  await expect(
    results.locator('[data-compare-panel] h3').first(),
  ).toBeInViewport();
  await expect(
    results.getByRole('button', { name: 'Export JSON' }),
  ).toBeHidden();
  await page
    .getByRole('combobox', { name: 'Topic', exact: true })
    .selectOption('immigration');
  await page
    .getByRole('button', { name: 'Compare', exact: true })
    .press('Enter');
  const heading = results.getByRole('heading', {
    name: 'Immigration',
    exact: true,
  });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport();
  await results.getByRole('button', { name: 'Edit selection' }).press('Enter');
  await expect(page.locator('#en-compare-form')).toBeFocused();
  await expect(heading).toHaveText('Immigration');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
});

test('les menus des comparateurs réservent le même espace au chevron sur mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [path, form] of [
      ['/comparer/', '#compare-form'],
      ['/en/compare/', '#en-compare-form'],
    ]) {
      await page.goto(path);
      const menus = page.locator(`${form} select:visible`);
      await expect(menus.first()).toBeVisible();
      for (const menu of await menus.all()) {
        await expect(menu).toHaveCSS('padding-block-start', '10.4px');
        await expect(menu).toHaveCSS('padding-inline-end', '44.8px');
        await expect(menu).toHaveCSS(
          'background-image',
          colorScheme === 'dark'
            ? /data:image\/svg\+xml.*fafafa/i
            : /data:image\/svg\+xml.*202a32/i,
        );
      }
    }
  }
});
