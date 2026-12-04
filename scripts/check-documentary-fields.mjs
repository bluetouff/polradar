import { open, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { z } from 'astro/zod';
import {
  collectiveLabel,
  unspecifiedCollective,
} from '../src/lib/attribution.mjs';
import { buildDocumentRegister } from '../src/lib/document-register.ts';
import { isPublicSourceUrl } from '../src/lib/source-url.mjs';
import {
  dateSchema,
  idSchema,
  measureSnapshotSchema,
  sourceRefSchema,
} from '../src/lib/schema.mjs';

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
const emptyField = (value) =>
  !value?.trim() ||
  /^non (?:renseigné|précisé|documenté|indiqué)e?s?\.?$/iu.test(value.trim());
const textKey = (text) =>
  text?.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase() ?? '';

const highImpactFields = new Set(['conditions', 'financement', 'montants']);
const severityOrder = { haute: 0, moyenne: 1, basse: 2 };

function documentAddress(value) {
  if (!isPublicSourceUrl(value)) return null;
  const url = new URL(value);
  url.hash = '';
  return url.href;
}

function registeredCoverage(documents) {
  if (documents === undefined) return null;
  const addresses = new Set();
  let reviewed = 0;
  let remaining = 0;
  for (const { coverage } of documents) {
    for (const unit of coverage?.units ?? []) {
      if (unit.review === 'relue' || unit.review === 'sans-engagement-precis') {
        reviewed++;
        const address = documentAddress(unit.sourceUrl);
        if (address) addresses.add(address);
      } else {
        remaining++;
      }
    }
  }
  return {
    documentsAvecUniteRelue: addresses.size,
    unitesRelues: reviewed,
    unitesAExaminerOuCompleter: remaining,
  };
}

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
      return emptyField(fiche.timing);
    case 'beneficiaires':
      return emptyField(fiche.beneficiaries);
    case 'financement':
      return emptyField(fiche.financing);
    case 'montants':
      return fiche.amounts.length === 0;
    case 'conditions':
      return ![...fiche.metrics, ...fiche.amounts].some(
        ({ condition }) => textKey(condition) === textKey(value),
      );
  }
}

export function auditDocumentaryFields(
  measures,
  sources,
  excerpts,
  { versions, watch = [], registeredDocuments } = {},
) {
  const bySource = new Map(sources.map((source) => [source.id, source]));
  const byMeasure = new Map(measures.map((measure) => [measure.id, measure]));
  const files = new Map();
  const measureIdsBySource = new Map();
  const measuresWithFacts = new Set();
  const measuresWithReviewedExcerpts = new Set();
  const citedDocuments = new Set();
  const documentsWithReviewedExcerpts = new Set();
  const reviewedPassages = new Set();
  const historyByMeasure = new Map();
  const unresolvedVersions = new Set();
  for (const version of versions ?? []) {
    if (!historyByMeasure.has(version.measureId))
      historyByMeasure.set(version.measureId, []);
    historyByMeasure.get(version.measureId).push(version);
  }
  const report = {
    version: 2,
    perimetre:
      'Contrôle des champs structurés, des fiches et versions présentes, et des preuves disponibles dans les extraits relus et le dernier relevé de veille.',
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
    registre: [],
  };
  function register(code, gravite, details) {
    report.registre.push({
      id: [code, details.fiche ?? details.sourceId, details.champ]
        .filter(Boolean)
        .join(':'),
      code,
      gravite,
      statut: 'a-verifier',
      fichesAffectees: 1,
      ...details,
    });
  }
  function record(fiche, field, claim, proof) {
    if (
      !proof ||
      unresolvedVersions.has(fiche.id) ||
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
    const identity = { fiche: fiche.id, revision: fiche.revision };
    for (const collection of [fiche.sourceRefs, fiche.metrics, fiche.amounts]) {
      for (const { sourceId } of collection) {
        if (!sourceId) continue;
        if (!measureIdsBySource.has(sourceId))
          measureIdsBySource.set(sourceId, new Set());
        measureIdsBySource.get(sourceId).add(fiche.id);
      }
    }
    const unitless = [
      ['chiffres', fiche.metrics],
      ['montants', fiche.amounts],
    ].flatMap(([champ, values]) =>
      values.flatMap(({ value, unit, label, sourceId }, index) =>
        !Number.isFinite(value) || (typeof unit === 'string' && unit.trim())
          ? []
          : [{ champ, position: index + 1, libelle: label, sourceId }],
      ),
    );
    if (unitless.length)
      register('unite-manquante', 'haute', { ...identity, valeurs: unitless });
    if (collectiveLabel(fiche) === unspecifiedCollective)
      register('attribution-collective-a-preciser', 'moyenne', identity);
    if (versions !== undefined) {
      const history = (historyByMeasure.get(fiche.id) ?? []).sort(
        (left, right) => left.number - right.number,
      );
      const latest = history.at(-1);
      const current = history.find(({ number }) => number === fiche.revision);
      const duplicates = history
        .filter(
          (version, index) => version.number === history[index - 1]?.number,
        )
        .map(({ number }) => number);
      if (duplicates.length)
        register('revision-documentaire-dupliquee', 'haute', {
          ...identity,
          revisions: [...new Set(duplicates)],
        });
      if (duplicates.includes(fiche.revision)) unresolvedVersions.add(fiche.id);
      if (!current || latest.number > fiche.revision) {
        unresolvedVersions.add(fiche.id);
        register(
          latest?.number > fiche.revision
            ? 'revision-courante-depassee'
            : 'revision-courante-introuvable',
          'haute',
          { ...identity, derniereRevisionConnue: latest?.number ?? null },
        );
      } else if (!duplicates.includes(fiche.revision)) {
        const fields = Object.keys(measureSnapshotSchema.shape).filter(
          (field) => !isDeepStrictEqual(current.snapshot[field], fiche[field]),
        );
        if (fields.length) {
          unresolvedVersions.add(fiche.id);
          register('etat-courant-divergent', 'haute', {
            ...identity,
            champs: fields,
          });
        }
      }
    }
    for (const reference of fiche.sourceRefs) {
      const { fact } = reference;
      if (!fact) continue;
      report.faitsStructures++;
      measuresWithFacts.add(fiche.id);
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
      const address = documentAddress(proof.url);
      measuresWithReviewedExcerpts.add(fiche.id);
      documentsWithReviewedExcerpts.add(address);
      reviewedPassages.add(
        JSON.stringify([
          address,
          new URL(proof.url).hash,
          textKey(proof.repere),
        ]),
      );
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
    if (readings.length > 1) {
      report.aArbitrer.push({
        ...entry,
        statut: 'lectures-distinctes',
        lectures: readings,
      });
      register('lectures-documentaires-distinctes', 'haute', entry);
    } else {
      report.propositions.push({
        ...entry,
        statut: 'validation-editoriale-requise',
        ...readings[0],
      });
      register(
        'champ-a-enrichir',
        highImpactFields.has(entry.champ) ? 'haute' : 'moyenne',
        entry,
      );
    }
  }
  const watchBySource = new Map(watch.map((entry) => [entry.sourceId, entry]));
  let watchedSources = 0;
  for (const [sourceId, ids] of measureIdsBySource) {
    const address = documentAddress(bySource.get(sourceId)?.url);
    const impact = {
      sourceId,
      fichesAffectees: ids.size,
      exemplesDeFiches: [...ids].sort().slice(0, 8),
    };
    if (!address) {
      register('source-documentaire-introuvable', 'haute', impact);
      continue;
    }
    citedDocuments.add(address);
    const last = watchBySource.get(sourceId);
    if (!last) continue;
    watchedSources++;
    if (last.status === 'accessible') continue;
    const evidence = {
      ...impact,
      url: address,
      releveLe: last.checkedAt,
      codeHttp: last.httpStatus,
      empreinteDuReleve: last.fingerprint,
      empreintePrecedente: last.previousFingerprint,
    };
    switch (last.status) {
      case 'modifie':
        register('empreinte-de-veille-modifiee', 'haute', evidence);
        break;
      case 'indisponible':
        register('source-indisponible-au-releve', 'haute', evidence);
        break;
      case 'bloque':
        register('acces-automatique-bloque', 'basse', evidence);
        break;
    }
  }
  report.registre.sort(
    (left, right) =>
      severityOrder[left.gravite] - severityOrder[right.gravite] ||
      right.fichesAffectees - left.fichesAffectees ||
      left.id.localeCompare(right.id, 'fr'),
  );
  report.couvertureDocumentaire = {
    fichesControlees: measures.length,
    fichesAvecFaitStructure: measuresWithFacts.size,
    sourcesReferencees: measureIdsBySource.size,
    documentsReferences: citedDocuments.size,
    sourcesAvecReleveDeVeille: watchedSources,
    fichesAvecPassageRelu: measuresWithReviewedExcerpts.size,
    documentsAvecPassageRelu: documentsWithReviewedExcerpts.size,
    passagesRelus: reviewedPassages.size,
    registreEditorial: registeredCoverage(registeredDocuments),
    documentsLusIntegralement: null,
  };
  report.suivi = {
    anomaliesDetectees: report.registre.length,
    correctionsValidees: null,
    anomaliesNonResolues: report.registre.length,
  };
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
        `Champs acceptés · ${fields.join(', ')}. Le registre interne est écrit en JSON sur la sortie standard.\n`,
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
  const names = [
    'measures',
    'sources',
    'versions',
    'watch',
    'candidates',
    'engagements',
    'events',
    'document-authors',
    'document-coverage',
  ];
  const [entries, excerpts] = await Promise.all([
    Promise.all(names.map(async (name) => [name, await readData(name)])),
    values.extraits ? loadReviewedExcerpts(values.extraits) : undefined,
  ]);
  const {
    'document-authors': documentAuthors,
    'document-coverage': coverage,
    ...corpus
  } = Object.fromEntries(entries);
  const registeredDocuments = buildDocumentRegister(
    { ...corpus, documentAuthors },
    coverage,
  );
  process.stdout.write(
    JSON.stringify(
      auditDocumentaryFields(corpus.measures, corpus.sources, excerpts, {
        versions: corpus.versions,
        watch: corpus.watch,
        registeredDocuments,
      }),
      null,
      2,
    ) + '\n',
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
