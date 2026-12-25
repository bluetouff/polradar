import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const question = 'retraites-conditions-depart';
const path = '/comparer/#comparaison?c=lepen%2Cattal&question=' + question;
const dataPath = '/api/indicateurs-documentaires.json';

test('la comparaison, l’export et le Studio conservent le même résultat et les passages', async ({
  page,
}) => {
  await page.setViewportSize({ width: 433, height: 850 });
  const result = await (await page.request.get(dataPath)).json();
  const indicator = result.items.find(
    ({ id }: { id: string }) => id === 'reperes-attal-retraites-1',
  );
  expect(indicator.references.version).toBe('attal-retraites-1-v2');
  expect(indicator.categories).toMatchObject({ D: 2, M: 3 });
  await page.goto(path);
  const reading = page.locator('#comparison-brief');
  await expect(reading).toContainText('Suppression de l’âge légal');
  await expect(reading).toContainText('40 à 42 annuités');
  const attal = reading.locator('article').filter({ hasText: 'Gabriel Attal' });
  const proof = attal.locator('summary').first();
  await proof.focus();
  await page.keyboard.press('Enter');
  await expect(attal.locator('details').first()).toHaveAttribute('open', '');
  await expect(proof).toBeFocused();
  await expect(
    attal.getByRole('link', { name: /modalités de départ/ }),
  ).toHaveAttribute('href', /^https:\/\/attalpresident\.fr\//);
  await proof.press('Enter');
  await page.locator('.programme-tools summary').press('Enter');
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter en JSON' }).click();
  const exported = JSON.parse(
    await readFile((await (await pending).path())!, 'utf8'),
  );
  expect(exported.sourceCommit).toBe(result.sourceCommit);
  expect(
    exported.indicators.find(({ id }: { id: string }) => id === indicator.id),
  ).toEqual(indicator);
  await attal
    .getByRole('link', { name: 'Lire les repères et les conditions' })
    .click();
  await expect(page.locator('#ce-que-l-engagement-precise')).toContainText(
    '2 repères documentés sur 5',
  );
  await expect(page.locator('#ce-que-l-engagement-precise')).toContainText(
    'Non trouvé dans les sources examinées',
  );
  await page.goBack();
  await expect(page.locator('#compare-question')).toHaveValue(question);
  await reading
    .locator('article')
    .filter({ hasText: 'Gabriel Attal' })
    .getByRole('link', { name: 'Studio', exact: true })
    .click();
  await expect(page.locator('#studio-item')).toHaveValue(
    'retraites-reperes-attal-retraites-1',
  );
  const drawing = await (
    await page.request.get(
      '/graphiques/studio/retraites-reperes-attal-retraites-1.svg',
    )
  ).text();
  const metadata = await page.evaluate(
    (svg) =>
      JSON.parse(
        new DOMParser()
          .parseFromString(svg, 'image/svg+xml')
          .querySelector('#studio-data')!.textContent!,
      ),
    drawing,
  );
  expect(metadata.documentaryIndicator).toEqual(indicator);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    433,
  );
});

test('la chronologie montre deux pièces datées, un résultat à relire et une date indéterminée', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 820 });
  await page.goto('/evolution/#ce-qui-a-change');
  const readout = page.locator('#ce-qui-a-change');
  await expect(readout).toContainText(
    '1 engagement présente une évolution datée',
  );
  const ame = readout.locator('#aide-medicale-2026-10-16');
  await expect(
    ame.getByRole('link', {
      name: 'Proposition de loi n° 1473, article unique ↗',
    }),
  ).toHaveAttribute('href', /#page=6$/);
  await expect(
    ame.getByRole('link', {
      name: 'Amendement II-CF681 au budget pour 2027 ↗',
    }),
  ).toHaveAttribute('href', /#page=2$/);
  await expect(readout).toContainText('Date de publication non établie');
  await expect(readout).toContainText('À relire');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
});

test('un lien figé identique passe par la copie, le partage natif et X, puis refuse une autre édition', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      value: async ({ url }: ShareData) => {
        document.documentElement.dataset.shared = url;
      },
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(url: string) {
          document.documentElement.dataset.copied = url;
        },
      },
    });
  });
  const { sourceCommit } = await (await page.request.get('/build.json')).json();
  const canonical = 'https://polradar.fr' + path + '&revision=' + sourceCommit;
  await page.goto(path);
  await expect(page.locator('#comparison-brief')).toBeVisible();
  await page.locator('.programme-tools summary').press('Enter');
  await page.getByLabel('Figer l’édition dans les liens').check();
  await page
    .getByRole('button', { name: 'Partager le lien', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-shared', canonical);
  const copy = page.getByRole('button', {
    name: 'Copier le lien',
    exact: true,
  });
  await copy.click();
  await expect(copy).toBeFocused();
  await expect(page.locator('html')).toHaveAttribute('data-copied', canonical);
  const social = new URL(
    (await page.locator('[data-share-platform="x"]').getAttribute('href'))!,
  );
  expect(social.searchParams.get('url')).toBe(canonical);
  await page.reload();
  await expect(page.getByLabel('Figer l’édition dans les liens')).toBeChecked();
  await expect(page.locator('#comparison-brief')).toBeVisible();
  await page.goto(path + '&revision=' + '0'.repeat(40));
  await expect(
    page.getByRole('heading', { name: 'Édition indisponible' }),
  ).toBeVisible();
  await expect(page.locator('#comparison-brief')).toBeHidden();
  await page
    .getByRole('link', {
      name: 'Ouvrir cette sélection dans l’édition courante',
    })
    .click();
  await expect(page.locator('#comparison-brief')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');
  await page.goto(
    '/studio/#retraites-reperes-attal-retraites-1?revision=' + '0'.repeat(40),
  );
  await expect(page.locator('#studio-status')).toContainText(
    'L’édition de ce résultat est indisponible',
  );
});

test('un choix de clarification relance la question par POST et garde le contexte dans Retour', async ({
  page,
}) => {
  const submitted: string[] = [];
  await page.route('**/api/v1/reponse', async (route) => {
    const { question } = route.request().postDataJSON();
    submitted.push(question);
    expect(route.request().method()).toBe('POST');
    expect(new URL(route.request().url()).search).toBe('');
    const clarify =
      question === 'Que proposent les candidats sur le nucléaire ?';
    await route.fulfill({
      json: {
        revisionDuSite: 'a'.repeat(40),
        donnees: {
          etat: 'partiel',
          motif: 'liste_bornee',
          intention: 'proposition',
          titre: clarify
            ? 'Propositions sur le nucléaire'
            : 'Propositions sur la dissuasion',
          explication: 'Résultats partiels.',
          couverture: { total: 98 },
          resultats: [
            {
              id: 'dissuasion',
              titre: 'Dissuasion nucléaire',
              url: '/themes/defense/',
              sources: [],
              chiffres: [],
            },
          ],
          liens: [],
          ...(clarify
            ? {
                clarifications: [
                  {
                    libelle: 'Dissuasion militaire',
                    url: '/recherche/#q-local=Quelles+propositions+sur+la+dissuasion+nucl%C3%A9aire+%3F&intention-locale=reponse',
                  },
                ],
              }
            : {}),
        },
      },
    });
  });
  await page.goto('/recherche/');
  await page
    .locator('#search-query')
    .fill('Que proposent les candidats sur le nucléaire ?');
  await page
    .getByRole('button', { name: 'Obtenir une réponse sourcée' })
    .click();
  await page
    .getByRole('link', { name: 'Dissuasion militaire', exact: true })
    .press('Enter');
  await expect(page.locator('#answer-title')).toHaveText(
    'Propositions sur la dissuasion',
  );
  await page.goBack();
  await expect(page.locator('#answer-title')).toHaveText(
    'Propositions sur le nucléaire',
  );
  expect(submitted).toEqual([
    'Que proposent les candidats sur le nucléaire ?',
    'Quelles propositions sur la dissuasion nucléaire ?',
  ]);
});

test('La limite à 67 ans reste visible avec les cinq repères et leur origine', async ({
  page,
}) => {
  const { items } = await (await page.request.get(dataPath)).json();
  const row = items.find(
    (x: { id: string }) => x.id === 'reperes-lepen-retraites-age-carriere',
  );
  expect(
    items.map((x: { review: { status: string } }) => x.review.status),
  ).toEqual(['conforme', 'conforme', 'conforme']);
  expect([row.numerator, row.denominator]).toEqual([5, 5]);
  expect(row.review.versions).toHaveLength(2);
  expect(row.links[0].to).toEqual(row.repers[3].sources[0].version);
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto(row.url);
  const detail = page.locator('#ce-que-l-engagement-precise');
  await expect(detail.locator('header .documentary-note')).toBeInViewport();
  await expect(detail.locator('header')).toContainText('67 ans');
  await expect(detail.locator('header')).toContainText(row.references.version);
  await page.goto(path);
  const panel = page
    .locator('#comparison-brief article')
    .filter({ hasText: 'Marine Le Pen' });
  await expect(panel.locator('.documentary-note')).toContainText('67 ans');
  await panel.getByText('Accès, pension et calendrier').press('Enter');
  await expect(
    panel.getByText('Ajustement de la pension', { exact: true }),
  ).toBeVisible();
  const svg = await (
    await page.request.get(
      '/graphiques/studio/retraites-reperes-lepen-retraites-age-carriere.svg',
    )
  ).text();
  const result = await page.evaluate((raw) => {
    const d = new DOMParser().parseFromString(raw, 'image/svg+xml');
    return {
      meta: JSON.parse(d.querySelector('#studio-data')!.textContent!)
        .documentaryIndicator,
      visible: [...d.querySelectorAll('text')]
        .map((e) => e.textContent)
        .join(' '),
    };
  }, svg);
  expect(result.meta).toEqual(row);
  expect(result.visible).toContain('67 ans');
  expect(result.visible).toContain(row.references.version);
});

test('Le Studio conserve les colonnes publiées et distingue les versions dans les pièces', async ({
  request,
  page,
}) => {
  const data = await (await request.get(dataPath)).json();
  await page.goto('/studio/');
  for (const entry of data.items) {
    const key = entry.studio.split('#')[1].split('?')[0];
    const xml = await (
      await request.get('/graphiques/studio/' + key + '.svg')
    ).text();
    const meta = await page.evaluate(
      (raw) =>
        JSON.parse(
          new DOMParser()
            .parseFromString(raw, 'image/svg+xml')
            .querySelector('#studio-data')!.textContent!,
        ),
      xml,
    );
    expect(meta.documentaryIndicator).toEqual(entry);
    expect(meta.columns).toHaveLength(entry.family === 'repères' ? 12 : 18);
    expect(meta.rows.length).toBeGreaterThan(0);
    for (const row of meta.rows) {
      expect(row).toHaveLength(meta.columns.length);
      expect(row[0]).toBe(data.sourceCommit);
      expect(row[2]).toBe(entry.dates.reviewedOn);
    }
  }
});
