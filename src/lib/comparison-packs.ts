import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { isCoalitionProjectMeasure } from './coalition-project';
import { matchesComparisonTheme } from './compare-selection';
import type {
  ComparisonChunk,
  ComparisonManifest,
  ComparisonRange,
  ComparisonSlice,
} from './comparison-data-types';
import { comparisonReading } from './comparison-readings';
import { dataset, type Measure, type MeasureVersion } from './data';
import { publicMeasure, publicVersion } from './public-corpus-records';
import { questions, questionThemes } from './questions';

const digest = (body: string) =>
  createHash('sha256').update(body).digest('hex');
export const comparisonResources = new Map<string, string>();

function publish(body: string) {
  const hash = digest(body);
  const length = Buffer.byteLength(body);
  if (length > 10 * 1024 * 1024)
    throw Error('Ressource du comparateur trop volumineuse');
  comparisonResources.set(hash, body);
  return { digest: hash, length };
}

function pack() {
  const values: string[] = [];
  let offset = 1; // The opening bracket of the JSON array.
  return {
    add(body: string): ComparisonRange {
      const length = Buffer.byteLength(body);
      const slice: ComparisonRange = [offset, length, digest(body)];
      values.push(body);
      offset += length + 1;
      return slice;
    },
    finish: () => publish('[' + values.join(',') + ']'),
  };
}

function packs() {
  const gzip = pack();
  const plain = pack();
  return {
    add(chunk: ComparisonChunk): ComparisonSlice {
      const json = JSON.stringify(chunk);
      const compressed = gzipSync(json, { level: 9 }).toString('base64');
      return {
        plain: plain.add(json),
        gzip: gzip.add(JSON.stringify(compressed)),
      };
    },
    finish: () => ({ gzip: gzip.finish(), plain: plain.finish() }),
  };
}

const measures = dataset.measures.map(publicMeasure);
const measureOrder = new Map(measures.map(({ id }, index) => [id, index]));
const versionOrder = new Map(
  dataset.versions.map(({ id }, index) => [id, index]),
);
const sourceOrder = new Map(
  dataset.sources.map(({ id }, index) => [id, index]),
);

function fragment(
  records: Measure[],
  versions: MeasureVersion[] = [],
  reviews: { sourceId: string }[] = [],
): ComparisonChunk {
  const sourceIds = new Set(reviews.map(({ sourceId }) => sourceId));
  for (const { sourceRefs } of versions.length
    ? versions.map(({ snapshot }) => snapshot)
    : records)
    for (const { sourceId } of sourceRefs) sourceIds.add(sourceId);
  return {
    measures: [...new Set(records.map(({ id }) => measureOrder.get(id)!))].map(
      (index) => [index, measures[index]],
    ),
    versions: [...new Set(versions.map(({ id }) => versionOrder.get(id)!))].map(
      (index) => [index, publicVersion(dataset.versions[index])],
    ),
    sources: [...sourceIds].map((id) => {
      const index = sourceOrder.get(id);
      if (index === undefined) throw Error('Source du comparateur introuvable');
      return [index, dataset.sources[index]];
    }),
  };
}

const byTheme = new Map(
  questionThemes.map(({ id }) => [
    id,
    measures.filter((measure) => matchesComparisonTheme(measure, id)),
  ]),
);

const comparisonThemeManifests = new Map(
  [...byTheme].map(([theme, records]) => {
    const output = packs();
    const shared = records.filter(isCoalitionProjectMeasure);
    const candidates: ComparisonManifest['candidates'] = Object.create(null);
    const separate = records.filter(
      (measure) => !isCoalitionProjectMeasure(measure),
    );
    for (const [id, own] of Map.groupBy(
      separate,
      ({ candidate }) => candidate,
    )) {
      const current = own.filter(({ scope }) => scope !== 'archive');
      const archive = own.filter(({ scope }) => scope === 'archive');
      candidates[id] = {
        ...(current.length ? { current: output.add(fragment(current)) } : {}),
        ...(archive.length ? { archive: output.add(fragment(archive)) } : {}),
      };
    }
    const manifest: ComparisonManifest = {
      candidates,
      ...(shared.length ? { shared: output.add(fragment(shared)) } : {}),
      ...output.finish(),
    };
    return [theme, publish(JSON.stringify(manifest)).digest];
  }),
);

const comparisonQuestionManifests = new Map(
  questions.map((question) => {
    const output = packs();
    const reading = comparisonReading(question);
    const shared = question.complements.filter(({ version }) =>
      isCoalitionProjectMeasure(version.snapshot),
    );
    const own = [
      ...question.entries,
      ...question.complements.filter(
        ({ version }) => !isCoalitionProjectMeasure(version.snapshot),
      ),
    ];
    const byCandidate = Map.groupBy(own, ({ measure }) => measure.candidate);
    const reviews = Map.groupBy(reading.reviews, ({ candidate }) => candidate);
    const candidates: ComparisonManifest['candidates'] = Object.create(null);
    for (const id of new Set([...byCandidate.keys(), ...reviews.keys()])) {
      const entries = byCandidate.get(id) ?? [];
      candidates[id] = {
        current: output.add(
          fragment(
            entries.map(({ measure }) => measure),
            entries.map(({ version }) => version),
            reviews.get(id),
          ),
        ),
      };
    }
    const themeCandidates = [
      ...new Set(
        (byTheme.get(question.theme) ?? [])
          .filter(({ scope }) => scope !== 'archive')
          .map(({ candidate }) => candidate),
      ),
    ];
    const manifest: ComparisonManifest = {
      candidates,
      reading,
      themeCandidates,
      ...(shared.length
        ? {
            shared: output.add(
              fragment(
                shared.map(({ measure }) => measure),
                shared.map(({ version }) => version),
              ),
            ),
          }
        : {}),
      ...output.finish(),
    };
    return [question.id, publish(JSON.stringify(manifest)).digest];
  }),
);

export const comparisonCatalogue = publish(
  JSON.stringify({
    themes: Object.fromEntries(comparisonThemeManifests),
    questions: Object.fromEntries(comparisonQuestionManifests),
  }),
).digest;
