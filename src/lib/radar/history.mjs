import { readFileSync } from 'node:fs';
import { z } from 'astro/zod';
import { dateSchema, idSchema, publicUrlSchema } from '../schema.mjs';
import withdrawalRows from '../../data/radar-archive-withdrawals.json' with { type: 'json' };

export const revisionSchema = z.string().regex(/^[a-f0-9]{40}$/);
const instant = z.iso.datetime();
const fingerprint = z.string().regex(/^[a-f0-9]{64}$/);
const withdrawal = z.strictObject({
  on: dateSchema,
  reason: z.string().trim().min(1).max(240),
});
export const archiveLimit = 1024;
const counts = z.strictObject({
  surveys: z.number().int().nonnegative(),
  scenarios: z.number().int().nonnegative(),
  observations: z.number().int().nonnegative(),
  institutes: z.number().int().nonnegative(),
  proposals: z.number().int().nonnegative(),
});
const context = z.strictObject({
  candidacies: z
    .array(
      z.strictObject({
        status: z.string().min(1).max(120),
        count: z.number().int().positive(),
      }),
    )
    .max(40),
  announced: z
    .array(
      z.strictObject({
        date: dateSchema,
        source: publicUrlSchema,
        title: z.string().min(1).max(320),
      }),
    )
    .max(3),
  economy: z
    .array(
      z.strictObject({
        id: idSchema,
        title: z.string().min(1).max(120),
        period: z.string().regex(/^20\d{2}(?:-Q[1-4]|-(?:0[1-9]|1[0-2]))?$/),
        value: z.string().regex(/^-?\d{1,13}(?:\.\d{1,10})?$/),
        flag: z.string().regex(/^[a-z: ]{0,18}$/),
        unit: z.enum(['%', '% du PIB', 'M€']),
        updatedAt: z.iso.datetime({ offset: true }),
        source: publicUrlSchema,
      }),
    )
    .max(3),
});
const archivePreview = z.strictObject({
  reviewedThrough: dateSchema.nullable(),
  priorities: z
    .strictObject({
      institute: z.string().min(1).max(100),
      commissioner: z.string().min(1).max(100),
      question: z.string().min(1).max(450),
      base: z.string().min(1).max(320),
      optionsAllowed: z.number().int().positive(),
      source: publicUrlSchema,
      notice: publicUrlSchema,
      options: z
        .array(
          z.strictObject({
            label: z.string().min(1).max(100),
            percentage: z.number().min(0).max(100).nullable(),
          }),
        )
        .max(40),
    })
    .nullable(),
});
export const archiveEntry = z
  .strictObject({
    id: revisionSchema,
    sourceCommit: revisionSchema,
    methodVersion: idSchema,
    asOf: dateSchema,
    observedAt: instant,
    publishedAt: instant.nullable(),
    sha256: fingerprint,
    counts,
    context: context.optional(),
    withdrawal: withdrawal.optional(),
    preview: archivePreview.optional(),
  })
  .refine(
    ({ id, sourceCommit, observedAt, publishedAt }) =>
      id === sourceCommit && (!publishedAt || publishedAt <= observedAt),
  );
export const historyIndex = z
  .array(archiveEntry)
  .max(archiveLimit)
  .refine(
    (rows) =>
      new Set(rows.map(({ id }) => id)).size === rows.length &&
      rows.every(
        (row, i) => i === 0 || row.observedAt <= rows[i - 1].observedAt,
      ),
  );
export const editionRegister = z
  .object({
    version: z.literal(1),
    sourceCommit: revisionSchema,
    methodVersion: idSchema,
    asOf: dateSchema,
    publishedAt: instant.nullable(),
    counts,
    surveys: z.array(z.tuple([idSchema, fingerprint])).max(10000),
    proposals: z.array(z.tuple([idSchema, idSchema])).max(60000),
    context: context.optional(),
  })
  .refine(
    (row) =>
      row.counts.surveys === row.surveys.length &&
      row.counts.proposals === row.proposals.length &&
      new Set(row.surveys.map(([id]) => id)).size === row.surveys.length &&
      new Set(row.proposals.map(([id]) => id)).size === row.proposals.length,
  );
const historySchema = z.strictObject({
  previous: editionRegister.nullable(),
  entries: historyIndex,
});
const historyFile = '.cache/polradar-radar-history.json';
function loadHistory() {
  let bytes;
  try {
    bytes = readFileSync(historyFile, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { previous: null, entries: [] };
  }
  if (Buffer.byteLength(bytes) > 8 * 1024 * 1024)
    throw Error('Index des éditions du Radar trop volumineux');
  return historySchema.parse(JSON.parse(bytes));
}
export const radarHistory = loadHistory();
/** @param {z.infer<typeof archiveEntry>[]} entries */
export function archiveRegister(entries, withdrawals = withdrawalRows) {
  const changes = z
    .array(withdrawal.extend({ id: revisionSchema }))
    .max(archiveLimit)
    .parse(withdrawals);
  const byId = new Map(
    changes.map(({ id, on, reason }) => [id, { on, reason }]),
  );
  if (byId.size !== changes.length) throw Error('Retrait Radar dupliqué');
  return entries.map((entry) => {
    const notice = byId.get(entry.id) ?? entry.withdrawal;
    return notice
      ? { ...entry, context: undefined, preview: undefined, withdrawal: notice }
      : entry;
  });
}

export const archiveData = (sha) =>
  'https://github.com/bluetouff/polradar/releases/download/site-' +
  revisionSchema.parse(sha) +
  '/radar-v1.json';

export function projectArchive(entry, dataset) {
  if (
    dataset.version !== 1 ||
    dataset.sourceCommit !== entry.sourceCommit ||
    dataset.asOf !== entry.asOf ||
    dataset.methodVersion !== entry.methodVersion
  )
    throw Error('Le JSON figé ne correspond pas au registre Radar');
  const survey = dataset.priorities?.survey;
  return archivePreview.parse({
    reviewedThrough: dataset.methodologyReviewedThrough ?? null,
    priorities: survey
      ? {
          institute: survey.institute,
          commissioner: survey.commissioner,
          question: survey.question,
          base: survey.base,
          optionsAllowed: survey.optionsAllowed,
          source: survey.source,
          notice: survey.notice,
          options: survey.options.map(({ label, percentage }) => ({
            label,
            percentage,
          })),
        }
      : null,
  });
}

export function verifiedEdition(entries, publication, sha256, observedAt) {
  const previous = editionRegister.parse(publication);
  const known = historyIndex.parse(entries);
  const entry = archiveEntry.parse({
    id: previous.sourceCommit,
    sourceCommit: previous.sourceCommit,
    methodVersion: previous.methodVersion,
    asOf: previous.asOf,
    counts: previous.counts,
    context: previous.context,
    observedAt,
    publishedAt: null,
    sha256,
  });
  const prior = known.find(({ id }) => id === entry.id);
  if (prior) {
    if (prior.sha256 !== entry.sha256 || prior.asOf !== entry.asOf)
      throw Error('Empreinte de l’édition archivée différente');
    return known;
  }
  if (known.length === archiveLimit)
    throw Error(
      'Index Radar plein. Partitionnez les archives avant une nouvelle publication.',
    );
  return historyIndex.parse([entry, ...known]);
}

export function archivedAt(entries, asOf) {
  const cutoff = instant.parse(asOf);
  return (
    historyIndex
      .parse(entries)
      .filter((entry) => (entry.publishedAt ?? entry.observedAt) <= cutoff)
      .sort((a, b) =>
        (b.publishedAt ?? b.observedAt).localeCompare(
          a.publishedAt ?? a.observedAt,
        ),
      )
      .at(0) ?? null
  );
}
