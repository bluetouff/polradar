import { gzipSync } from 'node:zlib';
import { candidateById, measures, measureVersions } from './data';
import { createHash } from 'node:crypto';
import { englishEvidencePublication } from './documentary-english';
import { publicCorpus } from './public-corpus';
import { jsonPacks } from './json-packs';
import { publicVersion } from './public-corpus-records';
import type { ComparisonPack, ComparisonRange } from './comparison-data-types';

const { resources, publish, pack } = jsonPacks();
export { resources as historyResources };

// A record with just one version already has two addressable JSON objects
// in the public exports. Index their UTF-8 bytes instead of shipping copies.
function indexRows<T>(
  document: object,
  key: string,
  rows: T[],
  id: (row: T) => string,
) {
  const bytes = Buffer.from(JSON.stringify(document));
  const prefix = Buffer.from('"' + key + '":[');
  let cursor = bytes.indexOf(prefix);
  if (cursor < 0) throw Error('Collection absente : ' + key);
  cursor += prefix.length;
  const index = new Map<string, ComparisonRange>();
  for (const row of rows) {
    const body = Buffer.from(JSON.stringify(row));
    if (!bytes.subarray(cursor, cursor + body.length).equals(body))
      throw Error('Position JSON invalide : ' + id(row));
    index.set(id(row), [
      cursor,
      body.length,
      createHash('sha256').update(body).digest('hex'),
    ]);
    cursor += body.length + 1;
  }
  return index;
}

function versionRanges() {
  const corpus = publicCorpus();
  return indexRows(corpus, 'versions', corpus.versions, (row) => row.id);
}
const originals = versionRanges();
const book = englishEvidencePublication();
const translations = indexRows(
  book,
  'policies',
  book.policies,
  (row) => row.versionId,
);
const copies = new Map<
  string,
  { title: string; summary: string; detailUrl?: string }
>(book.policies.map((copy) => [copy.versionId, copy]));
const fields = book.historyFields;

function recordHistory(id: string) {
  const versions = measureVersions(id);
  if (!versions.length) throw Error('Historique absent pour ' + id);
  const recordHref = copies.get(versions.at(-1)!.id)?.detailUrl;
  return versions.map((version) => {
    const copy = copies.get(version.id);
    return {
      ...publicVersion(version),
      english: copy && {
        title: copy.title,
        summary: copy.summary,
        href: copy.detailUrl ?? (recordHref && recordHref + '#' + version.id),
      },
      fields: fields[version.id],
    };
  });
}
export type HistoryVersion = ReturnType<typeof recordHistory>[number];

export type HistoryManifest = {
  pack: ComparisonPack;
  ranges: Record<
    string,
    | ComparisonRange
    | { original: ComparisonRange; translation?: ComparisonRange }
  >;
};
type Choice = {
  id: string;
  label: string;
  lang: string;
};
export type HistoryMenu = { manifest: string; choices: Choice[] }[];

const menus: Record<'fr' | 'en', HistoryMenu> = { fr: [], en: [] };
// Keep each per-selection index small and stay within the file count budget.
const groupSize = 64;
for (let start = 0; start < measures.length; start += groupSize) {
  const output = pack();
  const ranges: HistoryManifest['ranges'] = Object.create(null);
  const fr: Choice[] = [];
  const en: Choice[] = [];
  for (const measure of measures.slice(start, start + groupSize)) {
    const { id, title, candidate } = measure;
    const author = candidateById(candidate).name;
    const rows = recordHistory(id);
    const copy = rows.at(-1)!.english;
    const original = originals.get(rows[0].id);
    // Keep revisions together even when their source rows are far apart.
    // Astro's development endpoints do not support partial responses.
    ranges[id] =
      import.meta.env.PROD && rows.length === 1 && original && !rows[0].fields
        ? { original, translation: translations.get(rows[0].id) }
        : output.add(JSON.stringify(rows));
    fr.push({ id, label: author + ' · ' + title, lang: 'fr' });
    en.push({
      id,
      label: author + ' · ' + (copy?.title ?? title),
      lang: copy ? 'en' : 'fr',
    });
  }
  const manifest = publish(
    JSON.stringify({ pack: output.finish(), ranges }),
  ).digest;
  menus.fr.push({ manifest, choices: fr });
  menus.en.push({ manifest, choices: en });
}

function publishMenu(menu: HistoryMenu) {
  const json = JSON.stringify(menu);
  return {
    plain: publish(json).digest,
    gzip: publish(
      JSON.stringify(gzipSync(json, { level: 9 }).toString('base64')),
    ).digest,
  };
}
export const historyMenus = {
  fr: publishMenu(menus.fr),
  en: publishMenu(menus.en),
};
