import { z } from 'astro/zod';
import data from '../data/patrimoine.json' with { type: 'json' };

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const text = z.string().min(1).max(900);
const secureUrl = z.url({ protocol: /^https$/ }).refine((value) => {
  const url = new URL(value);
  return !url.username && !url.password && !url.port;
});
const publication = z.strictObject({
  url: secureUrl,
  label: text,
  kind: z.enum(['officielle', 'archive-hatvp', 'copie-hatvp']),
});
const amount = z.strictObject({
  cents: z.int().nonnegative(),
  passage: text,
  source: publication.optional(),
  observedAt: z.iso.date().optional(),
  perimeter: z.enum(['declarant', 'communaute', 'indivision']).optional(),
});
export const patrimoineChartKeys = /** @type {const} */ ([
  'net',
  'debts',
  'campaignDebts',
  'property',
  'communityProperty',
  'sci',
  'bank',
  'currentAccount',
  'lifeInsurance',
]);
const declaration = z.strictObject({
  id: slug,
  person: slug,
  label: text,
  election: z.int().min(1900).max(2100).optional(),
  referenceDate: z.iso.date().nullable(),
  dateKind: z.enum(['situation', 'signature', 'depot']).optional(),
  published: z.iso.date().optional(),
  source: publication,
  amounts: z.strictObject({
    assets: amount.optional(),
    debts: amount.optional(),
    campaignDebts: amount.optional(),
    bank: amount.optional(),
    currentAccount: amount.optional(),
    lifeInsurance: amount.optional(),
    financialInstruments: amount.optional(),
    unlistedHoldings: amount.optional(),
    mandateIncome: amount.optional(),
    property: amount.optional(),
    communityProperty: amount.optional(),
    sci: amount.optional(),
    net: amount.extend({ cents: z.int() }).optional(),
  }),
  comparable: z.array(z.enum(patrimoineChartKeys)),
  note: text.optional(),
});
const patrimoineSchema = z.strictObject({
  people: z.array(z.strictObject({ id: slug, name: text })),
  elections: z.array(
    z.strictObject({
      year: z.int(),
      candidates: z.array(slug),
      listUrl: secureUrl,
      publicationUrl: secureUrl,
    }),
  ),
  declarations: z.array(declaration),
  municipal: z.array(
    z.strictObject({
      id: slug,
      name: text,
      office: text,
      since: z.iso.date(),
      election: secureUrl,
      register: secureUrl.optional(),
      publicationNote: text.optional(),
      interests: z.array(
        z.strictObject({ date: z.iso.date(), label: text, url: secureUrl }),
      ),
    }),
  ),
});

export const patrimoine = patrimoineSchema.parse(data);
export const patrimoineUrl = (person) => `/patrimoine/${person}/`;
export const municipalPatrimoineUrl = (id) => `/patrimoine/#municipales-${id}`;
export const patrimoineMetric = {
  assets: 'Actif brut déclaré',
  debts: 'Dettes déclarées',
  campaignDebts: 'Prêts de campagne déclarés',
  net: 'Patrimoine net déclaré',
  bank: 'Comptes et liquidités déclarés',
  currentAccount: 'Solde du compte courant déclaré',
  lifeInsurance: 'Assurances-vie déclarées',
  financialInstruments: 'PEA et comptes-titres déclarés',
  unlistedHoldings: 'Autres valeurs non cotées déclarées',
  mandateIncome: 'Revenus déclarés sur la période du mandat',
  property: 'Immobilier détenu directement',
  communityProperty: 'Immobilier de la communauté déclaré',
  sci: 'Parts de sociétés civiles immobilières déclarées',
};
export const patrimoineDateLabels = {
  situation: 'Situation au',
  signature: 'Déclaration signée le',
  depot: 'Déclaration déposée le',
};

const locales = { fr: 'fr-FR', en: 'en-GB' };
const formatters = (locale) => ({
  euros: new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }),
  date: new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }),
});
const formats = { fr: formatters(locales.fr), en: formatters(locales.en) };
/** @param {number} cents @param {'fr'|'en'} [language] */
export const formatPatrimoine = (cents, language = 'fr') =>
  formats[language].euros.format(cents / 100);
/** @param {string} date @param {'fr'|'en'} [language] */
export const datePatrimoine = (date, language = 'fr') =>
  formats[language].date.format(new Date(date));

/**
 * @param {{ assets?: { cents: number, observedAt?: string, perimeter?: string }, debts?: { cents: number, observedAt?: string, perimeter?: string }, net?: { cents: number } }} amounts
 * @param {string | null} [referenceDate]
 */
export function patrimoineNet({ assets, debts, net }, referenceDate = null) {
  if (net) return net.cents;
  if (
    !assets ||
    !debts ||
    !assets.perimeter ||
    assets.perimeter !== debts.perimeter
  )
    return null;
  const assetDate = assets.observedAt ?? referenceDate;
  const debtDate = debts.observedAt ?? referenceDate;
  return assetDate && assetDate === debtDate
    ? assets.cents - debts.cents
    : null;
}

export const situationDate = (row) =>
  !row.dateKind || row.dateKind === 'situation' ? row.referenceDate : null;

const observationDate = (row, key) => {
  const amount =
    key === 'net' && !row.amounts.net ? row.amounts.assets : row.amounts[key];
  return amount?.observedAt ?? situationDate(row);
};

export function patrimoineSeries(declarations) {
  return patrimoineChartKeys.flatMap((key) => {
    const points = declarations
      .filter(({ comparable }) => comparable.includes(key))
      .map((row) => ({
        id: row.id,
        date: observationDate(row, key),
        label: row.label,
        cents:
          key === 'net'
            ? patrimoineNet(row.amounts, situationDate(row))
            : row.amounts[key]?.cents,
      }))
      .filter(({ date, cents }) => date && Number.isSafeInteger(cents))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (new Set(points.map(({ date }) => date)).size !== points.length)
      return [];
    return points.length > 1 ? [{ key, points }] : [];
  });
}

export const patrimoineProfiles = patrimoine.people
  .map((person) => {
    const declarations = patrimoine.declarations
      .filter(({ person: id }) => id === person.id)
      .sort((a, b) =>
        (b.referenceDate ?? b.published ?? '').localeCompare(
          a.referenceDate ?? a.published ?? '',
        ),
      );
    return { ...person, declarations, series: patrimoineSeries(declarations) };
  })
  .filter(({ declarations }) => declarations.length > 0);

export function validatePatrimoine() {
  const known = new Set(patrimoine.people.map(({ id }) => id));
  const unique = (values) => new Set(values).size === values.length;
  const errors = [];
  if (!unique(patrimoine.people.map(({ id }) => id)))
    errors.push('Personne patrimoine en double');
  if (!unique(patrimoine.elections.map(({ year }) => year)))
    errors.push('Scrutin patrimoine en double');
  for (const { year, candidates } of patrimoine.elections) {
    if (!unique(candidates) || candidates.some((id) => !known.has(id)))
      errors.push(`Liste de candidats invalide pour ${year}`);
  }
  if (!unique(patrimoine.declarations.map(({ id }) => id)))
    errors.push('Déclaration de patrimoine en double');
  if (!unique(patrimoine.municipal.map(({ id }) => id)))
    errors.push('Mandat municipal en double');
  for (const row of patrimoine.declarations) {
    if (
      !known.has(row.person) ||
      (row.election !== undefined &&
        !patrimoine.elections.some(
          ({ year, candidates }) =>
            year === row.election && candidates.includes(row.person),
        ))
    )
      errors.push(`Personne ou scrutin absent pour ${row.id}`);
    if (
      !unique(row.comparable) ||
      row.comparable.some((key) => !observationDate(row, key)) ||
      (row.comparable.includes('net') &&
        patrimoineNet(row.amounts, situationDate(row)) === null) ||
      row.comparable.some((key) => key !== 'net' && !row.amounts[key])
    )
      errors.push(`Périmètre incomplet pour la courbe ${row.id}`);
    const observedDates = Object.values(row.amounts).map(
      (value) => value.observedAt,
    );
    if (
      row.published &&
      [row.referenceDate, ...observedDates].some(
        (date) => date && date > row.published,
      )
    )
      errors.push(
        `Date de référence postérieure à la publication pour ${row.id}`,
      );
  }
  return errors;
}
