import { expect, test, type Locator } from '@playwright/test';
import sharp from 'sharp';
import { readFile } from 'node:fs/promises';

test.use({ colorScheme: 'dark', reducedMotion: 'reduce' });

// Check the actual paper and both series, including images produced after page load.
async function palette(image: Locator) {
  const rgb = await sharp(await image.screenshot())
    .removeAlpha()
    .raw()
    .toBuffer();
  let paper = 0,
    signal = 0,
    silver = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    const [r, g, b] = [rgb[i], rgb[i + 1], rgb[i + 2]];
    if (r < 48 && g < 48 && b < 48) paper++;
    if (r > 240 && g < 125 && b < 130) signal++;
    if (r > 155 && r === g && r === b) silver++;
  }
  return {
    dark: paper > rgb.length / 6,
    signal: signal > 50,
    silver: silver > 50,
  };
}

const carbon = { dark: true, signal: true, silver: true };

test('le thème des graphiques reste indépendant entre les pages, les langues et les visites', async ({
  page,
  browser,
  context,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/territoires/');
  const dark = page.locator('[data-ink=carbon]');
  await expect(
    page.getByRole('button', { name: 'Automatique', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
  // Choosing the currently displayed palette is still an explicit choice.
  await dark.press('Space');
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await expect(dark).toBeFocused();
  await page.locator('.appearance-toggle').press('Enter');
  await page.goto('/en/studio/chart/fiscalite-csg/');
  await expect(page.locator('html')).toHaveAttribute(
    'data-appearance',
    'light',
  );
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#code-actualisee')).toHaveValue(/\/carbone\//);
  await expect(
    page.locator('[data-chart-asset][download]').first(),
  ).toHaveAttribute('href', /^\/carbone\//);
  await page.locator('[data-ink=light]').press('Enter');
  await page.locator('.appearance-toggle').press('Enter');
  const next = await browser.newContext({
    baseURL,
    storageState: await context.storageState(),
    colorScheme: 'light',
  });
  try {
    const visit = await next.newPage();
    await visit.goto('/studio/#fiscalite-csg');
    await expect(visit.locator('html')).toHaveAttribute(
      'data-appearance',
      'dark',
    );
    await expect(visit.locator('[data-ink=light]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(visit.locator('#studio-code')).toHaveValue(/<figure>/);
    await expect
      .poll(() => palette(visit.locator('#studio-img')))
      .toMatchObject({ dark: false });
  } finally {
    await next.close();
  }
});

test('les onglets et le retour arrière relisent le choix et ignorent les valeurs inconnues', async ({
  page,
  context,
}) => {
  const key = 'polradar.chart-theme.v1';
  await page.goto('/territoires/');
  const link = page.locator('[data-download]');
  const peer = await context.newPage();
  await peer.goto('/en/studio/chart/fiscalite-csg/');
  await peer.locator('[data-ink=light]').press('Enter');
  await expect(link).toHaveAttribute('download', 'polradar-sru-75056.svg');
  await peer
    .getByRole('button', { name: 'Automatic', exact: true })
    .press('Enter');
  expect(await peer.evaluate((k) => localStorage.getItem(k), key)).toBeNull();
  await expect(page.locator('[data-ink=auto]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(link).toHaveAttribute(
    'download',
    'polradar-sru-75056-carbone.svg',
  );
  await peer.close();
  await page.locator('[data-ink=light]').press('Enter');
  await page.evaluate((k) => {
    localStorage.setItem(k, 'unknown');
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true }),
    );
  }, key);
  await expect(link).toHaveAttribute(
    'download',
    'polradar-sru-75056-carbone.svg',
  );
  await page.locator('.appearance-toggle').press('Enter');
  await expect(link).toHaveAttribute('download', 'polradar-sru-75056.svg');
});

test('le choix reste utilisable sur la page si le stockage est bloqué', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Stockage bloqué', 'SecurityError');
      },
    });
  });
  await page.goto('/territoires/');
  await page.locator('[data-ink=light]').press('Enter');
  await page.locator('.appearance-toggle').press('Enter');
  await page.locator('.appearance-toggle').press('Enter');
  await expect(page.locator('[data-download]')).toHaveAttribute(
    'download',
    'polradar-sru-75056.svg',
  );
  await expect(page.locator('[data-ink=light]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.locator('[data-ink=auto]').press('Enter');
  await expect(page.locator('[data-download]')).toHaveAttribute(
    'download',
    'polradar-sru-75056-carbone.svg',
  );
});

test('Automatique suit le site après un choix identique et après une nouvelle visite', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('/territoires/');
  const automatic = page.getByRole('button', {
    name: 'Automatique',
    exact: true,
  });
  const link = page.locator('[data-download]');
  const code = page.locator('#territory-embed');
  const dark = await link.getAttribute('href');
  await page.locator('[data-ink=carbon]').press('Enter');
  await automatic.press('Space');
  await expect(automatic).toBeFocused();
  await expect(automatic).not.toHaveCSS('outline-style', 'none');
  await expect(page.locator('[data-ink][aria-pressed=true]')).toHaveText(
    'Automatique',
  );
  await expect(link).toHaveAttribute('href', dark!);
  await page.locator('.appearance-toggle').press('Enter');
  await expect(link).toHaveAttribute('download', 'polradar-sru-75056.svg');
  expect(await code.inputValue()).toContain(await link.getAttribute('href'));
  await page.reload();
  await expect(automatic).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute(
    'data-appearance',
    'light',
  );
  await page.locator('.appearance-toggle').press('Enter');
  await expect(link).toHaveAttribute('href', dark!);
  expect(await code.inputValue()).toContain(dark);
  for (const button of await page.locator('[data-ink]').all()) {
    const box = (await button.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
});

test('le Studio, le zoom et les exports partagent le thème choisi, indépendamment du site', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/studio/#fiscalite-csg');
  const chart = page.locator('#studio-img');
  const code = page.locator('#studio-code');
  await expect(code).toHaveValue(/<figure>/);
  await expect(chart).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
  const original = await chart.getAttribute('src');
  const snippet = await code.inputValue();
  await expect.poll(() => palette(chart)).toEqual(carbon);
  const zoom = page.locator('#studio-zoom-open');
  await zoom.press('Enter');
  await expect
    .poll(() => palette(page.locator('#studio-zoom-image')))
    .toEqual(carbon);
  await page.keyboard.press('Escape');
  await expect(zoom).toBeFocused();
  const dark = page.locator('[data-ink=carbon]');
  await dark.press('Enter');
  await page.locator('.appearance-toggle').press('Enter');
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await expect(chart).toHaveAttribute('src', original!);
  await expect(code).toHaveValue(snippet);
  expect(snippet).toContain(original);
  const take = async (format: string) => {
    const pending = page.waitForEvent('download');
    await page
      .getByRole('button', { name: format, exact: true })
      .press('Enter');
    const file = await pending;
    if (format !== 'CSV')
      expect(file.suggestedFilename()).toContain('-carbone.');
    return readFile(await file.path());
  };
  const svg = (await take('SVG')).toString();
  expect(svg).toEqual(
    Buffer.from(original!.split(',')[1], 'base64').toString(),
  );
  expect(svg).toContain('#ff666b');
  expect(
    await page.evaluate((source) => {
      const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
      return [...doc.querySelectorAll('text')]
        .filter(
          (el) =>
            el.textContent?.includes('déductible') ||
            el.textContent?.includes('Déductible'),
        )
        .map((el) => el.closest('[fill]')?.getAttribute('fill'));
    }, svg),
  ).toEqual(['#fafafa', '#fafafa']);
  expect(svg).toContain('studio-data');
  const png = await take('PNG');
  const { channels } = await sharp(png).stats();
  expect(channels[0].mean).toBeLessThan(128);
  const html = (await take('HTML autonome')).toString();
  expect(html).toContain(original);
  expect(html).toContain("default-src 'none'");
  const csv = await take('CSV');
  await page.locator('[data-ink=light]').press('Enter');
  await expect.poll(() => palette(chart)).toMatchObject({ dark: false });
  expect(await code.inputValue()).toContain(await chart.getAttribute('src'));
  expect(await take('CSV')).toEqual(csv);
});

test('les intégrations figées et actualisées gardent la palette choisie sur un site tiers', async ({
  page,
}) => {
  await page.goto('/questions/fiscalite-csg-salaires/');
  const chart = page.locator('.terrain-duo figure img');
  await expect.poll(() => palette(chart)).toEqual(carbon);
  await page.locator('#integrer > summary').press('Enter');
  await expect
    .poll(() => palette(page.locator('.preview-live img')))
    .toEqual(carbon);
  await page.locator('[data-mode="figee"] > summary').press('Enter');
  const frozen = page.locator('.preview-fixed img');
  await expect.poll(() => palette(frozen)).toEqual(carbon);
  const publisher = await page
    .context()
    .browser()!
    .newPage({ javaScriptEnabled: false, colorScheme: 'light' });
  try {
    const images: string[] = [];
    const code = await page
      .locator('textarea[data-chart-snippet]')
      .evaluateAll((nodes) =>
        nodes.map((el) => (el as HTMLTextAreaElement).value).join(''),
      );
    expect(code).toContain('https://polradar.fr/carbone/graphiques/csg.svg');
    await publisher.route('https://publisher.test/', (route) =>
      route.fulfill({ contentType: 'text/html', body: code }),
    );
    await publisher.route('https://polradar.fr/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      images.push(path);
      await route.fulfill({ response: await page.request.get(path) });
    });
    await publisher.goto('https://publisher.test/');
    await expect.poll(() => images).toEqual(['/carbone/graphiques/csg.svg']);
    const charts = publisher.locator('img');
    await expect(charts).toHaveCount(2);
    for (const image of await charts.all())
      await expect.poll(() => palette(image)).toEqual(carbon);
  } finally {
    await publisher.close();
  }
  await page.locator('[data-ink=light]').press('Enter');
  await expect.poll(() => palette(frozen)).toMatchObject({ dark: false });
  await expect.poll(() => palette(chart)).toMatchObject({ dark: false });
  await expect(page.locator('#code-actualisee')).toHaveValue(
    /https:\/\/polradar\.fr\/graphiques\/csg\.svg/,
  );
});

test('les cinq classes de la carte des médecins concordent avec la légende et la sélection', async ({
  page,
}) => {
  await page.goto('/questions/sante-installation-medecins/');
  const colors = (items: Locator) =>
    items.evaluateAll((nodes) => nodes.map((n) => getComputedStyle(n).fill));
  const key = await colors(page.locator('.terrain-legend rect'));
  expect(new Set(key).size).toBe(5);
  for (const fill of key) expect(fill).toMatch(/^rgb\((\d+), \1, \1\)$/);
  expect(new Set(await colors(page.locator('[id^="apl-dep-"]')))).toEqual(
    new Set(key),
  );
  const department = page.getByRole('combobox', {
    name: 'Consulter un département',
  });
  await department.selectOption('28');
  await expect(
    page.locator('.terrain-map g > path:last-child'),
  ).toHaveAttribute('id', 'apl-dep-28');
  await department.selectOption('974');
  const selected = page.locator('.terrain-map .selected-area');
  await expect(selected).toHaveCSS('stroke', 'rgb(255, 102, 107)');
  expect(await colors(selected)).toEqual(
    await colors(page.locator('#department-value .is-active rect')),
  );
});
