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
});
export const patrimoineChartKeys = /** @type {const} */ ([
  'net',
  'debts',
  'property',
  'communityProperty',
  'sci',
  'bank',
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
    bank: amount.optional(),
    lifeInsurance: amount.optional(),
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
      register: secureUrl,
      interests: z.array(
        z.strictObject({ date: z.iso.date(), label: text, url: secureUrl }),
      ),
    }),
  ),
});

export const patrimoine = patrimoineSchema.parse(data);
export const patrimoineUrl = (person) => `/patrimoine/${person}/`;
export const patrimoineMetric = {
  assets: 'Actif brut déclaré',
  debts: 'Dettes déclarées',
  net: 'Patrimoine net déclaré',
  bank: 'Comptes et liquidités déclarés',
  lifeInsurance: 'Assurances-vie déclarées',
  property: 'Immobilier détenu directement',
  communityProperty: 'Immobilier de la communauté déclaré',
  sci: 'Parts de sociétés civiles immobilières déclarées',
};
export const patrimoineDateLabels = {
  situation: 'Situation au',
  signature: 'Déclaration signée le',
  depot: 'Déclaration déposée le',
};

const euros = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});
export const formatPatrimoine = (cents) => euros.format(cents / 100);
export const datePatrimoine = (date) =>
  new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(date));

/**
 * @param {{ assets?: { cents: number }, debts?: { cents: number }, net?: { cents: number } }} amounts
 */
export function patrimoineNet({ assets, debts, net }) {
  return net?.cents ?? (assets && debts ? assets.cents - debts.cents : null);
}

export function patrimoineSeries(declarations) {
  return patrimoineChartKeys.flatMap((key) => {
    const points = declarations
      .filter(
        ({ comparable, referenceDate }) =>
          referenceDate && comparable.includes(key),
      )
      .map((row) => ({
        id: row.id,
        date: row.referenceDate,
        label: row.label,
        cents:
          key === 'net' ? patrimoineNet(row.amounts) : row.amounts[key]?.cents,
      }))
      .filter(({ cents }) => Number.isSafeInteger(cents))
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
      (row.comparable.length && !row.referenceDate) ||
      (row.comparable.includes('net') && patrimoineNet(row.amounts) === null) ||
      row.comparable.some((key) => key !== 'net' && !row.amounts[key])
    )
      errors.push(`Périmètre incomplet pour la courbe ${row.id}`);
    if (row.referenceDate && row.published && row.referenceDate > row.published)
      errors.push(
        `Date de référence postérieure à la publication pour ${row.id}`,
      );
  }
  return errors;
}
