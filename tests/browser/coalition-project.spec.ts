import { expect, test } from '@playwright/test';

const label = 'Projet de coalition LFI et Les Écologistes';
const aid =
  'Maintenir l’aide financière et les livraisons de matériel militaire et civil à l’Ukraine';
const slug =
  'projet-coalition-lfi-ecologistes-aide-financiere-militaire-civile-ukraine';

test('la proposition commune est visible une fois pour chaque sélection concernée', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  for (const ids of ['tondelier,lepen', 'melenchon,tondelier']) {
    await page.goto(`/comparer/#comparaison?question=aide-ukraine&c=${ids}`);
    await expect(page.locator('.comparison-card')).toHaveCount(2);
    await expect(page.getByRole('heading', { name: label })).toHaveCount(1);
    const link = page.getByRole('link', { name: aid });
    await expect(link).toHaveAttribute('href', `/mesures/${slug}/#version-1`);
    await expect(
      page.locator('.comparison-card').getByText(aid, { exact: true }),
    ).toHaveCount(0);
    await link.focus();
    await expect(link).toBeFocused();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(360);
  }
  await page.goto(
    '/comparer/#comparaison?question=aide-ukraine&c=lepen,philippe',
  );
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: label })).toHaveCount(0);
});

test('la question expose le projet et sa source en HTML sans JavaScript', async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto('/questions/aide-ukraine/');
  const section = page.getByRole('region', { name: label });
  await expect(section).toContainText(
    'soumis au vote des adhérents écologistes du 10 au 13 décembre 2026 et approuvé par 67 % des suffrages exprimés',
  );
  await expect(section.getByRole('link', { name: aid })).toHaveAttribute(
    'href',
    `/mesures/${slug}/#version-1`,
  );
  await section.getByText('Sources et dates').click();
  await expect(
    section.getByRole('link', { name: /Projet de protocole d’accord/ }),
  ).toHaveAttribute('href', /\.pdf#page=13$/);
  await context.close();
});

test('l’export comparateur restitue une seule fois la version du projet', async ({
  page,
}) => {
  await page.goto(
    '/comparer/#comparaison?question=aide-ukraine&c=tondelier,lepen',
  );
  await page.locator('.programme-tools summary').press('Enter');
  const exportButton = page.getByRole('button', { name: 'Exporter en JSON' });
  await expect(exportButton).toBeEnabled();
  const download = page.waitForEvent('download');
  await exportButton.click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  expect(result.sharedProgramme).toBeUndefined();
  const row = result.complements.filter(
    ({ measure }: { measure: { id: string } }) => measure.id === slug,
  );
  expect(row).toHaveLength(1);
  expect(row[0]).toMatchObject({
    shared: true,
    version: { id: `${slug}-v1` },
    measure: {
      partyAuthor: 'La France insoumise et Les Écologistes',
      scope: 'parti',
      sourceRefs: [
        {
          sourceId: 'ecologistes-projet-protocole-lfi-20261130',
          fragment: 'page=13',
        },
      ],
    },
  });
});
