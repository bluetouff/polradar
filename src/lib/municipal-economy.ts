export interface Economy {
  median?: number | 'C';
  poverty?: number | 'C';
  unemployment?: number;
  price?: number;
  sales?: number | 'boundary';
  revenue?: number;
  expenses?: number;
  debt?: number;
}
export interface EconomyArea {
  reference: Economy;
  communes: Record<string, Economy>;
}
export const economySources = {
  income: 'https://www.insee.fr/fr/statistiques/2521169',
  work: 'https://www.insee.fr/fr/statistiques/9002680',
  price: 'https://www.data.gouv.fr/datasets/statistiques-dvf',
  accounts:
    'https://www.data.gouv.fr/datasets/comptes-individuels-des-communes-fichier-global-2025',
};
export function economyPath(area: string) {
  if (!/^(?:[0-9]{2}|2[AB]|97[1-46])$/.test(area))
    throw Error('Département invalide');
  return '/data/territoires/' + area + '.json';
}
export function economyReading(
  local: Economy,
  ref: Economy,
  language: 'fr' | 'en',
) {
  const en = language === 'en';
  const t = (fr: string, english: string) => (en ? english : fr);
  const number = (n: number, decimals = 0) =>
    n.toLocaleString(en ? 'en-GB' : 'fr-FR', {
      maximumFractionDigits: decimals,
    });
  const euros = (n: number, decimals = 0) =>
    en ? '€' + number(n, decimals) : number(n, decimals) + ' €';
  const money = (n: number) => euros(n, 2);
  const pct = (n: number) => number(n, 1) + t(' %', '%');
  const poor = (n: number) => (n === 3 ? '≤ ' : n === 97 ? '≥ ' : '') + pct(n);
  const missing = t('Indisponible', 'Unavailable');
  const format = (value: unknown, print: (n: number) => string) =>
    value === 'C'
      ? t('Non diffusé', 'Withheld')
      : typeof value === 'number' && Number.isFinite(value)
        ? print(value)
        : missing;
  function compare(
    key: 'median' | 'poverty' | 'unemployment' | 'price',
    print: (n: number) => string,
  ) {
    const value = local[key],
      reference = ref[key];
    const comparable =
      typeof value === 'number' &&
      typeof reference === 'number' &&
      Number.isFinite(value) &&
      Number.isFinite(reference) &&
      value >= 0 &&
      reference >= 0 &&
      Math.max(value, reference) > 0 &&
      !(
        key === 'poverty' && [3, 97].some((n) => value === n || reference === n)
      );
    return {
      key,
      value: format(value, print),
      reference: format(reference, print),
      localWidth: comparable
        ? (100 * value) / Math.max(value, reference)
        : null,
      refWidth: comparable
        ? (100 * reference) / Math.max(value, reference)
        : null,
    };
  }
  const sales = local.sales;
  const saleNote =
    sales === 'boundary'
      ? t(
          'Périmètre ou code modifié pendant la période.',
          'Boundary or code changed during the period.',
        )
      : typeof sales === 'number' && Number.isSafeInteger(sales) && sales > 0
        ? number(sales) +
          (sales === 1 ? t(' vente', ' sale') : t(' ventes', ' sales')) +
          (sales < 5
            ? t(
                ' · minimum de 5 pour publier un prix',
                ' · at least 5 required to show a price',
              )
            : '')
        : t('Aucune série de ventes disponible.', 'No sales series available.');
  return {
    comparisons: [
      compare('median', euros),
      compare('poverty', poor),
      compare('unemployment', pct),
      compare('price', (n) => euros(n) + '/m²'),
    ],
    saleNote,
    accounts: (['revenue', 'expenses', 'debt'] as const).map((key) => ({
      key,
      value: format(local[key], money),
      negative: typeof local[key] === 'number' && local[key] < 0,
    })),
  };
}
