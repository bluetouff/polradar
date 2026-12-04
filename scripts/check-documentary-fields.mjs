import { open, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'astro/zod';
import { isPublicSourceUrl } from '../src/lib/source-url.mjs';
import { dateSchema, idSchema, sourceRefSchema } from '../src/lib/schema.mjs';

const fields = [
  'calendrier',
  'montants',
  'beneficiaires',
  'conditions',
  'financement',
];
const reviewedExcerpts = z.strictObject({
  version: z.literal(1),
  extraits: z
    .array(
      z.strictObject({
        fiche: idSchema,
        revision: z.number().int().positive(),
        champ: z.enum(fields),
        reference: sourceRefSchema
          .omit({ fact: true })
          .extend({
            locator: z.string().trim().min(1).max(1000),
          })
          .strict(),
        extrait: z.string().trim().min(1).max(400),
        reluLe: dateSchema,
      }),
    )
    .max(1000),
});

const fieldLabels = [
  ['calendrier', /^(?:calendrier|échéance|date d['’]entrée en vigueur)\b/i],
  ['montants', /^montants?\b/i],
  ['beneficiaires', /^(?:bénéficiaires?|publics? visés?)\b/i],
  ['conditions', /^(?:conditions?|exceptions?)\b/i],
  ['financement', /^(?:financement|mode de financement)\b/i],
];
const absence =
  /(?:^|[^\p{L}])(?:non (?:chiffré|renseigné|précisé|documenté|indiqué)e?s?|(?:aucun|aucune) (?:montant|date|financement|condition)s? (?:n['’]est |n['’]a été )?(?:précisé|indiqué|documenté)e?s?)(?=$|[^\p{L}])/iu;
const textKey = (text) =>
  text?.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase() ?? '';

function addressedProof(source, reference, nature) {
  if (!isPublicSourceUrl(source?.url)) return null;
  const url = new URL(source.url);
  if (reference.fragment) url.hash = reference.fragment;
  if (!isPublicSourceUrl(url.href)) return null;
  return {
    nature,
    sourceId: source.id,
    document: source.title,
    url: url.href,
    repere: reference.locator,
    publication: source.published ?? source.publishedYear ?? null,
    consultation: source.checked ?? null,
  };
}

function isUnfilled(fiche, field, value) {
  switch (field) {
    case 'calendrier':
      return !fiche.timing?.trim();
    case 'beneficiaires':
      return !fiche.beneficiaries?.trim();
    case 'financement':
      return !fiche.financing?.trim();
    case 'montants':
      return fiche.amounts.length === 0;
    case 'conditions':
      return ![...fiche.metrics, ...fiche.amounts].some(
        ({ condition }) => textKey(condition) === textKey(value),
      );
  }
}

export function auditDocumentaryFields(measures, sources, excerpts) {
  const bySource = new Map(sources.map((source) => [source.id, source]));
  const byMeasure = new Map(measures.map((measure) => [measure.id, measure]));
  const files = new Map();
  const report = {
    perimetre:
      'Champs structurés des fiches, à partir des faits déjà saisis et des extraits relus fournis. Le rapport ne contrôle pas les mentions en prose et ne couvre pas le texte intégral des documents.',
    fichesExaminees: measures.length,
    faitsStructures: 0,
    extraitsRelus: 0,
    couverture: Object.fromEntries(
      ['beneficiaries', 'timing', 'financing', 'metrics', 'amounts'].map(
        (field) => [field, { renseignes: 0, avecRepereSource: 0 }],
      ),
    ),
    propositions: [],
    aArbitrer: [],
  };
  function record(fiche, field, claim, proof) {
    if (
      !proof ||
      absence.test(claim.texte) ||
      !isUnfilled(fiche, field, claim.texte)
    )
      return;
    const key = JSON.stringify([fiche.id, fiche.revision, field]);
    if (!files.has(key)) {
      files.set(key, {
        fiche: fiche.id,
        revision: fiche.revision,
        champ: field,
        valeurs: new Map(),
      });
    }
    const { valeurs } = files.get(key);
    // Keep distinct qualifiers separate before requesting a review.
    const reading = JSON.stringify(
      [
        claim.texte,
        claim.contexte,
        claim.sujet,
        claim.unite,
        claim.periode,
        claim.condition,
      ].map(textKey),
    );
    if (!valeurs.has(reading))
      valeurs.set(reading, { claim, sources: new Map() });
    const entry = valeurs.get(reading);
    if (JSON.stringify(claim) < JSON.stringify(entry.claim))
      entry.claim = claim;
    entry.sources.set(JSON.stringify(proof), proof);
  }

  for (const fiche of measures) {
    for (const [field, counts] of Object.entries(report.couverture)) {
      const value = fiche[field];
      if (Array.isArray(value)) {
        if (!value.length) continue;
        // The entire quantitative field is traceable when every value identifies
        // one passage. Multiple repères in the same document are ambiguous.
        if (
          value.every(({ sourceId }) => {
            const passages = new Set(
              fiche.sourceRefs
                .filter((ref) => ref.sourceId === sourceId)
                .map((ref) => JSON.stringify([ref.locator, ref.fragment])),
            );
            return passages.size === 1;
          })
        )
          counts.avecRepereSource++;
      } else {
        if (!value?.trim()) continue;
        if (fiche.sourceRefs.some((ref) => ref.fields?.includes(field)))
          counts.avecRepereSource++;
      }
      counts.renseignes++;
    }
    for (const reference of fiche.sourceRefs) {
      const { fact } = reference;
      if (!fact) continue;
      report.faitsStructures++;
      const field = fieldLabels.find(([, pattern]) =>
        pattern.test(fact.label),
      )?.[0];
      if (!field || absence.test(fact.label)) continue;
      const proof = addressedProof(
        bySource.get(reference.sourceId),
        reference,
        'fait-structure',
      );
      record(
        fiche,
        field,
        {
          texte: fact.value,
          contexte: fact.basis ?? null,
          sujet: fact.subject,
          unite: fact.unit ?? null,
          periode: fact.period ?? null,
          condition: fact.condition ?? null,
        },
        proof,
      );
    }
  }
  if (excerpts !== undefined) {
    for (const row of reviewedExcerpts.parse(excerpts).extraits) {
      const fiche = byMeasure.get(row.fiche);
      if (fiche?.revision !== row.revision)
        throw Error(
          `Extrait rattaché à une fiche ou révision inconnue · ${row.fiche}`,
        );
      if (
        !fiche.sourceRefs.some((ref) => ref.sourceId === row.reference.sourceId)
      )
        throw Error(`Extrait d’une source étrangère à la fiche · ${row.fiche}`);
      const proof = addressedProof(
        bySource.get(row.reference.sourceId),
        row.reference,
        'extrait-relu',
      );
      if (!proof)
        throw Error(`Adresse publique invalide · ${row.reference.sourceId}`);
      report.extraitsRelus++;
      record(
        fiche,
        row.champ,
        {
          texte: row.extrait,
          contexte: null,
          sujet: null,
          unite: null,
          periode: null,
          condition: null,
        },
        {
          ...proof,
          reluLe: row.reluLe,
        },
      );
    }
  }
  for (const key of [...files.keys()].sort()) {
    const { valeurs, ...entry } = files.get(key);
    const readings = [...valeurs.keys()].sort().map((reading) => {
      const { sources: proofs, claim } = valeurs.get(reading);
      return {
        ...claim,
        sources: [...proofs.keys()].sort().map((id) => proofs.get(id)),
      };
    });
    if (readings.length > 1)
      report.aArbitrer.push({
        ...entry,
        statut: 'lectures-distinctes',
        lectures: readings,
      });
    else
      report.propositions.push({
        ...entry,
        statut: 'validation-editoriale-requise',
        ...readings[0],
      });
  }
  return report;
}

async function loadReviewedExcerpts(path) {
  const file = await open(path, 'r');
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > 2 * 1024 * 1024)
      throw Error('Fichier d’extraits invalide ou trop volumineux.');
    return JSON.parse(await file.readFile('utf8'));
  } finally {
    await file.close();
  }
}

async function main() {
  const { values } = parseArgs({
    options: { extraits: { type: 'string' }, help: { type: 'boolean' } },
  });
  if (values.help) {
    process.stdout.write(
      'node scripts/check-documentary-fields.mjs [--extraits fichier.json]\n' +
        'Extraits relus au format {version:1,extraits:[{fiche,revision,champ,reference:{sourceId,locator,fragment?},extrait,reluLe}]}.\n' +
        `Champs acceptés · ${fields.join(', ')}. Le contrôle écrit le rapport JSON sur la sortie standard.\n`,
    );
    return;
  }
  const readData = async (name) =>
    JSON.parse(
      await readFile(
        new URL(`../src/data/${name}.json`, import.meta.url),
        'utf8',
      ),
    );
  const [measures, sources, excerpts] = await Promise.all([
    readData('measures'),
    readData('sources'),
    values.extraits ? loadReviewedExcerpts(values.extraits) : undefined,
  ]);
  process.stdout.write(
    JSON.stringify(
      auditDocumentaryFields(measures, sources, excerpts),
      null,
      2,
    ) + '\n',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
