import { createHash } from 'node:crypto';
import { z } from 'astro/zod';
import { dateSchema, idSchema, publicUrlSchema } from './schema.mjs';

const text = z.string().trim().min(1).max(650);
const bilingual = z.strictObject({ fr: text, en: text });
const document = z.strictObject({ candidate: idSchema, url: publicUrlSchema });
const pdf = document.extend({
  pages: z.number().int().min(1).max(9999),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
const organization = z.strictObject({
  id: idSchema,
  name: text,
  label: bilingual,
  publication: publicUrlSchema,
  published: dateSchema.nullable(),
  documents: z.array(z.union([pdf, document])).min(1),
});
const milestone = z.strictObject({
  value: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  approximate: z.boolean(),
  year: z.number().int().min(2000).max(2100),
});
const timeline = z.strictObject({
  unit: z.literal('points-de-recharge-poids-lourds'),
  baseline: milestone,
  proposal: milestone,
  scopeMatch: z.literal('unconfirmed'),
});
const reply = z.strictObject({
  candidate: idSchema,
  locator: z.union([
    z.number().int().positive(),
    z.string().regex(/^[1-9]\d?\.[1-9]\d?$/),
  ]),
  change: z.enum([
    'acceleration',
    'maintien',
    'application',
    'extension',
    'revision',
    'suppression',
    'indetermine',
  ]),
  stance: z.enum(['proposition', 'ouverture', 'reserve']),
  short: bilingual,
  summary: bilingual,
  impact: bilingual,
  followUp: bilingual,
  comparison: timeline.optional(),
});
const schema = z.strictObject({
  checked: dateSchema,
  organizations: z.array(organization).min(1),
  topics: z
    .array(
      z.strictObject({
        id: idSchema,
        organization: idSchema,
        theme: idSchema,
        label: bilingual,
        question: bilingual,
        baseline: z.strictObject({
          kind: z.enum(['plan', 'droit', 'adopte']),
          summary: bilingual,
          sources: z
            .array(z.strictObject({ title: text, url: publicUrlSchema }))
            .min(1),
        }),
        responses: z.array(reply).min(1),
      }),
    )
    .min(1),
});

export function consultationEdition(input, corpus, sourceCommit) {
  const { checked, organizations, topics } = schema.parse(input);
  if (checked > corpus.meta.edition)
    throw Error('Relecture postérieure à l’édition');
  const seen = new Set();
  function unique(key) {
    if (seen.has(key)) throw Error('Doublon dans les consultations : ' + key);
    seen.add(key);
  }
  for (const org of organizations) {
    unique('organisation:' + org.id);
    if (org.published && org.published > checked)
      throw Error('Publication postérieure à la relecture');
    for (const doc of org.documents) {
      unique('document:' + org.id + ':' + doc.candidate);
      unique(doc.url);
      const url = new URL(doc.url);
      if (
        !corpus.candidates.some((c) => c.id === doc.candidate) ||
        url.origin !== new URL(org.publication).origin ||
        url.hash ||
        'pages' in doc !== url.pathname.toLowerCase().endsWith('.pdf')
      )
        throw Error('Document de consultation incohérent : ' + doc.candidate);
    }
  }
  const items = topics.flatMap((topic) => {
    unique('sujet:' + topic.id);
    const org = organizations.find((o) => o.id === topic.organization);
    if (!org || !corpus.themes.some((t) => t.id === topic.theme))
      throw Error('Sujet de consultation inconnu : ' + topic.id);
    return topic.responses.map((row) => {
      const id = idSchema.parse([org.id, topic.id, row.candidate].join('-'));
      unique('réponse:' + id);
      const doc = org.documents.find((d) => d.candidate === row.candidate);
      if (
        !doc ||
        ('pages' in doc
          ? typeof row.locator !== 'number' || row.locator > doc.pages
          : typeof row.locator !== 'string')
      )
        throw Error('Passage absent du document : ' + id);
      if (row.stance !== 'proposition' && row.change !== 'indetermine')
        throw Error('Position non arrêtée : ' + id);
      const dates = row.comparison;
      if (
        (row.change === 'acceleration') !== Boolean(dates) ||
        (dates &&
          (topic.baseline.kind !== 'plan' ||
            dates.baseline.year <= dates.proposal.year ||
            dates.baseline.value !== dates.proposal.value))
      )
        throw Error('Calendriers non comparables : ' + id);
      const author = corpus.candidates.find((c) => c.id === row.candidate).name;
      const source = {
        url: doc.url + ('pages' in doc ? '#page=' + row.locator : ''),
        page: typeof row.locator === 'number' ? row.locator : null,
        question: typeof row.locator === 'string' ? row.locator : null,
        sha256: 'sha256' in doc ? doc.sha256 : null,
        collectionUrl: org.publication,
        collectionPublished: org.published,
        responseDate: null,
      };
      const entry = {
        id,
        title: author + ' · ' + org.name + ' · ' + topic.question.fr,
        url: '/consultations/#' + id,
        urlEn: '/en/consultations/#' + id,
        candidate: row.candidate,
        author,
        organization: org.id,
        organizationName: org.name,
        topic: topic.id,
        subject: topic.label,
        short: row.short,
        theme: topic.theme,
        question: topic.question,
        baseline: topic.baseline,
        position: row.summary,
        source,
        stance: row.stance,
        change: row.change,
        comparison: dates
          ? {
              ...dates,
              yearsEarlier: dates.baseline.year - dates.proposal.year,
            }
          : null,
        impact: row.impact,
        followUp: row.followUp,
      };
      // The evidence fingerprint is independent of unrelated site releases.
      const evidenceSha256 = createHash('sha256')
        .update(JSON.stringify(entry))
        .digest('hex');
      return { ...entry, evidenceSha256, checked, sourceCommit };
    });
  });
  return { version: 1, sourceCommit, checked, items };
}
