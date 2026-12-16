import { z } from 'astro/zod';
import { civilDateInParis, dateSchema, idSchema } from './schema.mjs';

const text = z.string().trim().min(1).max(1200);
const reference = z.strictObject({
  sourceId: idSchema,
  label: text,
  fact: z
    .strictObject({
      kind: z.enum([
        'option',
        'delai',
        'date-effet',
        'modalite',
        'nature-regle',
        'intitule',
      ]),
      label: z.string().trim().min(1).max(160),
      value: z.string().trim().min(1).max(160),
      unit: z.string().trim().min(1).max(32).optional(),
      basis: z.string().trim().min(1).max(240),
      condition: z.string().trim().min(1).max(600).optional(),
    })
    .refine(
      ({ kind, value }) =>
        kind !== 'date-effet' || dateSchema.safeParse(value).success,
      { path: ['value'], message: 'Date de prise d’effet invalide.' },
    )
    .refine(
      ({ kind, unit }) =>
        unit === undefined || kind === 'option' || kind === 'delai',
      { path: ['unit'], message: 'Ce type de fait ne prend pas d’unité.' },
    )
    .optional(),
});
const rule = z.strictObject({
  title: text,
  body: text,
  refs: z.array(reference).min(1).max(4),
});

export const digitalLawSchema = z.strictObject({
  asOf: dateSchema,
  sections: z
    .array(
      z.strictObject({
        id: idSchema,
        title: text,
        icon: idSchema,
        cases: z
          .array(
            z.strictObject({
              id: idSchema,
              slug: z.union([
                z.literal(''),
                idSchema,
                z.templateLiteral([idSchema, '/', idSchema]),
              ]),
              label: text,
              question: text,
              context: text,
              icon: idSchema,
              rules: z.array(rule).min(1).max(4),
              positionOnly: z.boolean().optional(),
              changes: z.array(
                z.strictObject({
                  versionId: idSchema,
                  title: text,
                  body: text,
                }),
              ),
              relatedMeasures: z.array(idSchema).max(5).optional(),
              parliament: rule
                .extend({
                  adoptedOn: dateSchema.optional(),
                  stages: z
                    .array(z.strictObject({ date: dateSchema, label: text }))
                    .min(2)
                    .max(5)
                    .optional(),
                })
                .optional(),
            }),
          )
          .min(1)
          .max(8),
      }),
    )
    .min(1),
});

export const digitalLawRoot = '/numerique/ce-qui-changerait/';
export const digitalLawPath = (slug) =>
  slug ? `${digitalLawRoot}${slug}/` : digitalLawRoot;
export const digitalLawProofAnchor = (caseId, versionId) =>
  `parcours-${caseId}-${versionId}`;

export function validateDigitalLaw(config, dataset, now = new Date()) {
  const errors = [];
  const sources = new Map(dataset.sources.map((row) => [row.id, row]));
  const measures = new Map(dataset.measures.map((row) => [row.id, row]));
  const versions = new Map(dataset.versions.map((row) => [row.id, row]));
  const caseIds = new Set();
  const slugs = new Set();
  const sectionIds = new Set();
  if (config.asOf > civilDateInParis(now))
    errors.push('Numérique et droit en vigueur : date de consultation future.');
  for (const section of config.sections) {
    if (sectionIds.has(section.id))
      errors.push(
        `Numérique et droit en vigueur : section en double (${section.id}).`,
      );
    sectionIds.add(section.id);
    for (const item of section.cases) {
      if (caseIds.has(item.id) || slugs.has(item.slug))
        errors.push(`${item.id} : situation ou adresse en double.`);
      caseIds.add(item.id);
      slugs.add(item.slug);
      if (!item.changes.length && !item.parliament)
        errors.push(
          `${item.id} : proposition ou texte parlementaire manquant.`,
        );
      // Adoption and verification of existing law are distinct dates.
      const adopted = item.parliament?.adoptedOn;
      if (adopted && adopted > civilDateInParis(now))
        errors.push(`${item.id} : date d’adoption future.`);
      const parliamentaryDate = adopted ?? config.asOf;
      for (const rule of [
        ...item.rules,
        ...(item.parliament ? [item.parliament] : []),
      ]) {
        const limit =
          rule === item.parliament ? parliamentaryDate : config.asOf;
        for (const { sourceId } of rule.refs) {
          const source = sources.get(sourceId);
          if (
            source?.kind !== 'institution' ||
            (source.published && source.published > limit)
          )
            errors.push(
              `${item.id} : référence juridique invalide (${sourceId}).`,
            );
        }
      }
      const stages = item.parliament?.stages ?? [];
      if (
        (adopted && stages.length > 0 && stages.at(-1).date !== adopted) ||
        stages.some(
          ({ date }, index) =>
            date > parliamentaryDate ||
            (index > 0 && date <= stages[index - 1].date),
        )
      )
        errors.push(`${item.id} : étapes parlementaires non chronologiques.`);
      const seen = new Set();
      for (const versionId of [
        ...item.changes.map((c) => c.versionId),
        ...(item.relatedMeasures ?? []),
      ]) {
        const version = versions.get(versionId);
        const measure = measures.get(version?.measureId);
        const snapshot = version?.snapshot;
        if (
          !measure ||
          !snapshot ||
          !['parti', 'campagne', 'orientation'].includes(snapshot.scope) ||
          version.observedOn > config.asOf ||
          !snapshot.sourceRefs.length ||
          snapshot.sourceRefs.some(
            ({ sourceId }) =>
              !['parti', 'campagne'].includes(sources.get(sourceId)?.kind),
          )
        )
          errors.push(
            `${item.id} : version officielle invalide (${versionId}).`,
          );
        if (seen.has(versionId))
          errors.push(`${item.id} : version en double (${versionId}).`);
        seen.add(versionId);
      }
    }
  }
  if (!slugs.has(''))
    errors.push(
      'Numérique et droit en vigueur : situation d’entrée manquante.',
    );
  return errors;
}
