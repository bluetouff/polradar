import { expect, test } from '@playwright/test';

const retirement = 'retraites-conditions-depart';
const selection = `#comparaison?c=melenchon%2Cphilippe&question=${retirement}`;
const canonical = 'https://polradar.fr/comparer/';

test('les cinq partages et la copie transportent la même sélection privée', async ({
  page,
  baseURL,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(link: string) {
          document.documentElement.dataset.lienCopie = link;
        },
      },
    });
  });
  const external: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== new URL(baseURL!).origin)
      external.push(request.url());
  });
  await page.goto('/comparer/' + selection);
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  const links = page.getByRole('navigation', { name: 'Partager cette page' });
  const destinations = [
    { name: 'X', param: 'url' },
    { name: 'Bluesky', param: 'text', inText: true },
    { name: 'LinkedIn', param: 'url' },
    { name: 'Facebook', param: 'u' },
    { name: 'E-mail', param: 'body', inText: true },
  ];
  await expect(links.getByRole('link')).toHaveCount(destinations.length);
  for (const { name, param, inText } of destinations) {
    const link = links.getByRole('link', { name, exact: true });
    const intent = new URL((await link.getAttribute('href'))!);
    const value = intent.searchParams.get(param);
    expect(inText ? value?.split('\n').at(-1) : value).toBe(
      canonical + selection,
    );
    expect(intent.hash).toBe('');
    await expect(link).toHaveAttribute('referrerpolicy', 'no-referrer');
  }
  await page
    .getByRole('button', { name: 'Copier le lien', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute(
    'data-lien-copie',
    canonical + selection,
  );
  await page.reload();
  await expect(page.locator('#compare-question')).toHaveValue(retirement);
  await expect(page.locator('#compare-candidate-0')).toHaveValue('melenchon');
  await expect(page.locator('#compare-candidate-1')).toHaveValue('philippe');
  expect(new URL(page.url()).search).toBe('');
  expect(external).toEqual([]);
});

test('le partage d’un ancien lien et le repli de copie utilisent le fragment', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText() {
          throw new DOMException(
            'Accès au presse-papiers refusé',
            'NotAllowedError',
          );
        },
      },
    });
  });
  await page.goto(
    `/comparer/?c=melenchon%2Cphilippe&question=${retirement}&utm_source=exemple`,
  );
  await expect(page.locator('#compare-question')).toHaveValue(retirement);
  await expect(page.locator('.comparison-card')).toHaveCount(2);
  await page
    .getByRole('button', { name: 'Copier le lien', exact: true })
    .click();
  const field = page.getByRole('textbox', { name: 'Lien de comparaison' });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue(canonical + selection);
  await page
    .locator('#compare-question')
    .selectOption('climat-production-nucleaire');
  expect(new URL(page.url()).search).toBe('');
  const target = page
    .getByRole('navigation', { name: 'Partager cette page' })
    .getByRole('link', { name: 'X', exact: true });
  await expect
    .poll(async () => {
      const intent = new URL((await target.getAttribute('href'))!);
      const url = new URL(intent.searchParams.get('url')!);
      return new URLSearchParams(url.hash.split('?')[1]).get('question');
    })
    .toBe('climat-production-nucleaire');
  await page.goBack();
  await expect(page.locator('#compare-question')).toHaveValue(retirement);
  await expect
    .poll(async () => {
      const intent = new URL((await target.getAttribute('href'))!);
      return intent.searchParams.get('url');
    })
    .toBe(canonical + selection);
});

test('le filtre des questions est utilisable avec le clavier sur petit écran', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/comparer/' + selection);
  const trigger = page.getByRole('button', { name: 'Filtrer les questions' });
  const dialog = page.getByRole('dialog', { name: 'Filtrer les questions' });
  const search = dialog.getByRole('searchbox', { name: 'Mot-clé ou thème' });
  const question = page.getByRole('combobox', { name: 'Question précise' });
  await expect(question).toHaveValue(retirement);
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(search).toBeFocused();
  await search.fill('age depart retraite');
  await expect(
    dialog.getByRole('button', { name: /À quel âge et après combien/ }),
  ).toHaveAttribute('aria-current', 'true');
  await search.fill('mot-inexistant-zzzz');
  await expect(dialog.getByRole('status')).toHaveText(
    'Aucune question trouvée',
  );
  await search.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(question).toHaveValue(retirement);
  await page.keyboard.press('Enter');
  await search.fill('nucleaire production electrique');
  await search.press('ArrowDown');
  await expect(
    dialog.getByRole('button', {
      name: 'Quelle place donner au nucléaire dans la production électrique ?',
    }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(question).toBeFocused();
  await expect(question).toHaveValue('climat-production-nucleaire');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.goBack();
  await expect(question).toHaveValue(retirement);

  await trigger.evaluate(async (button) => {
    if (!(button instanceof HTMLButtonElement))
      throw new Error('Commande du sélecteur absente');
    button.click();
    const picker =
      document.querySelector<HTMLDialogElement>('#compare-picker')!;
    const closed = new Promise((resolve) =>
      picker.addEventListener('close', resolve, { once: true }),
    );
    picker.close();
    button.click();
    await closed;
  });
  await search.fill('nucleaire production electrique');
  await search.press('ArrowDown');
  await expect(
    dialog.getByRole('button', {
      name: 'Quelle place donner au nucléaire dans la production électrique ?',
    }),
  ).toBeFocused();
});
