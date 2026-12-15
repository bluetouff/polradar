import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import apl from '../../src/data/territoires/apl.json' with { type: 'json' };
import departments from '../../src/data/territoires/departements.json' with { type: 'json' };
test('la paie est calculée sur place sans transmettre ni conserver le salaire', async ({
  page,
}) => {
  await page.goto('/economie/simulateurs/');
  const field = page.getByLabel('Salaire brut mensuel en euros');
  await expect(field).toBeVisible();
  const calls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('20000') || r.method() !== 'GET') calls.push(r.url());
  });
  await field.fill('20000');
  await page.getByRole('button', { name: 'Calculer' }).click();
  await expect(page.locator('#salary-total')).toHaveText(/1\s814,21/);
  expect(page.url()).not.toContain('20000');
  await field.fill('2,345');
  await page.getByRole('button', { name: 'Calculer' }).click();
  await expect(field).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#salary-result')).toBeHidden();
  expect(calls).toEqual([]);
  const stored = await page.evaluate(() => [
    ...Object.values(localStorage),
    ...Object.values(sessionStorage),
  ]);
  expect(stored.join('')).not.toContain('20000');
});
test('le même territoire relie l’offre de soins, le logement et les résultats électoraux', async ({
  page,
}) => {
  await page.setViewportSize({ width: 365, height: 780 });
  await page.goto('/territoires/#commune=97120');
  await expect(page.locator('[data-feedback]')).toContainText('97120');
  await expect(page.locator('[data-place]')).toContainText('Pointe-à-Pitre');
  const expected = apl['97120'].toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  await expect(page.locator('[data-context-field=access] dd')).toHaveText(
    expected,
  );
  const department = departments.find((d) => d.code === '971')!;
  await expect(
    page.locator('[data-context-field=department] dt'),
  ).toContainText(department.name);
  await expect(page.locator('[data-context-field=department] dd')).toHaveText(
    department.value!.toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }),
  );
  await expect(
    page.getByRole('link', { name: 'Propositions sur les médecins' }),
  ).toHaveAttribute('href', /commune=97120$/);
  await expect(page.locator('[data-local-election]')).toHaveAttribute(
    'href',
    '/communes/#commune=97120',
  );
  await page.goto('/territoires/#commune=97611');
  await expect(page.locator('[data-feedback]')).toContainText('97611');
  await expect(page.locator('[data-context-field=access] dd')).toHaveText(
    'Non disponible',
  );
  await expect(page.locator('[data-context-field=department] dd')).toHaveText(
    'Non disponible',
  );
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(366);
});

test('le choix du thème suit la commune, le zoom, le SVG et le code à intégrer', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/territoires/');
  const preview = page.locator('[data-local-figure] [data-chart]').first();
  const toggle = page.locator('.appearance-toggle');
  const link = page.locator('[data-download]');
  const original = await link.getAttribute('href');
  const palette = async (image: typeof preview) => {
    const rgb = await sharp(await image.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer();
    const colors = new Set<number>();
    for (let i = 0; i < rgb.length; i += 3) colors.add(rgb.readUIntBE(i, 3));
    return colors.has(0x101010) &&
      colors.has(0xff666b) &&
      colors.has(0xfafafa) &&
      !colors.has(0xf4f9f9)
      ? 'carbone'
      : colors.has(0xf4f9f9) && colors.has(0x216761)
        ? 'clair'
        : 'autre';
  };
  await expect.poll(() => palette(preview)).toBe('clair');
  await page.locator('[data-ink=carbon]').press('Enter');
  await expect.poll(() => palette(preview)).toBe('carbone');
  await expect(link).not.toHaveAttribute('href', original!);
  await expect(link).toHaveAttribute(
    'href',
    (await preview.getAttribute('src'))!,
  );
  await expect(link).toHaveAttribute(
    'download',
    'polradar-sru-75056-carbone.svg',
  );
  const input = page.locator('#territory-query');
  await input.fill('35238');
  await input.press('Enter');
  await expect(preview).toHaveAttribute('alt', /Rennes/);
  await expect.poll(() => palette(preview)).toBe('carbone');
  const zoom = page.locator('[data-expand-chart]');
  await zoom.press('Enter');
  await expect
    .poll(() => palette(page.locator('[data-chart-dialog] img')))
    .toBe('carbone');
  await page.keyboard.press('Escape');
  await expect(zoom).toBeFocused();
  const url = await link.getAttribute('href');
  expect(url).not.toBe(original);
  expect(await page.locator('#territory-embed').inputValue()).toContain(url);
  expect(Buffer.from(url!.split(',')[1], 'base64').toString()).not.toContain(
    'prefers-color-scheme',
  );
  await toggle.press('Enter');
  await page.locator('[data-ink=light]').press('Enter');
  await expect.poll(() => palette(preview)).toBe('clair');
  await expect(link).not.toHaveAttribute('href', url!);
  await expect(link).toHaveAttribute('download', 'polradar-sru-35238.svg');
  expect(await page.locator('#territory-embed').inputValue()).toContain(
    await preview.getAttribute('src'),
  );
});

test('Rennes exporte son propre graphique et le lien Studio annonce une carte nationale', async ({
  page,
}) => {
  await page.setViewportSize({ width: 365, height: 780 });
  await page.goto('/territoires/#commune=35238');
  await expect(page.locator('[data-place]')).toContainText('Rennes');
  await page.reload();
  await expect(page.locator('[data-place]')).toContainText('Rennes');
  const downloadLink = page.getByRole('link', { name: 'Télécharger le SVG' });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    downloadLink.click(),
  ]);
  expect(download.suggestedFilename()).toBe('polradar-sru-35238.svg');
  const svg = await readFile(await download.path(), 'utf8');
  expect(svg).toContain('Logement social · Rennes');
  expect(svg).toContain('35238');
  expect(svg).toContain('inventaire 2025');
  expect(svg).toContain('Ministère du Logement');
  const link = page.getByRole('link', {
    name: 'Carte nationale de l’accès aux généralistes par département (Studio)',
  });
  await link.click();
  await expect(page).toHaveURL(/\/studio\/#soins-generalistes$/);
  await expect(page.locator('#studio-title')).toHaveText(
    'Accès aux médecins généralistes',
  );
  await expect(page.locator('#studio-date')).toHaveText('DREES · 2024');
});

test('la fiche distingue une valeur nulle, un taux non chiffré et une absence de données', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/territoires/');
  const search = page.locator('#territory-query');
  const select = async (code: string) => {
    await search.fill(code);
    await search.press('Enter');
    await expect(page.locator('[data-place]')).toBeFocused();
    await expect(page.locator('[data-place]')).toContainText(code);
    expect(
      await page.locator('html').evaluate((el) => el.scrollWidth),
    ).toBeLessThanOrEqual(320);
  };
  const bar = page.locator('[data-context-field=access] [data-ratio]');
  const circle = page.locator(
    '[data-context-field=participation] [data-ratio]',
  );
  await expect(circle.locator('circle')).toHaveAttribute(
    'stroke-dasharray',
    /^74\.0/,
  );
  await select('01019');
  await expect(bar).toBeVisible();
  await expect(bar.locator('rect')).toHaveAttribute('width', '0');
  await expect(page.locator('[data-local-figure]')).toBeHidden();
  await expect(page.locator('[data-facts]')).toContainText(
    'absente du fichier',
  );
  await select('97611');
  await expect(bar).toBeHidden();
  await expect(circle).toBeHidden();
  await select('59002');
  await expect(page.locator('[data-chart]')).toHaveAttribute(
    'alt',
    /Plus de 25 %/,
  );
  await expect(circle).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(link: string) {
          document.documentElement.dataset.copiedCommune = link;
        },
      },
    });
  });
  await page.locator('[data-share-commune]').click();
  await expect(page.locator('[data-share-status]')).toContainText('Lien copié');
  await expect(page.locator('html')).toHaveAttribute(
    'data-copied-commune',
    page.url(),
  );
  await select('97120');
  await expect(page.locator('[data-chart]')).toHaveAttribute(
    'alt',
    /Taux atypique/,
  );
  await expect(page.locator('[data-facts]')).toContainText('121,87');
});

test('la synthèse communale est lisible sans script', async ({ browser }) => {
  const page = await browser.newPage({
    javaScriptEnabled: false,
    viewport: { width: 375, height: 844 },
  });
  try {
    await page.goto('/en/local-indicators/');
    await expect(page.locator('[data-context-field=population] dd')).toHaveText(
      '2,103,778',
    );
    await expect(page.locator('[data-chart]')).toHaveAttribute('alt', /23.21%/);
    await expect(page.locator('[data-form]')).toBeHidden();
    await page.locator('.local-coverage summary').click();
    await expect(page.locator('.local-coverage')).toContainText('34,875');
  } finally {
    await page.close();
  }
});
