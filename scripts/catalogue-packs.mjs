import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  proposalEntries,
  documentEntries,
} from '../src/lib/catalogue-entries.ts';
import { sourceTitle } from '../src/lib/english-source-titles.ts';

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const compress = (value) =>
  gzipSync(JSON.stringify(value), { level: 9 }).toString('base64');

// A block is small enough to read a sparse page of results. Larger files
// batch the blocks for free text searches and explicit exports.
const blockSize = 32;
const blocksPerFile = 32;

function facets({
  candidate,
  candidates,
  theme,
  themes,
  scope,
  year,
  type,
  birthUntil,
  title,
}) {
  return {
    candidate,
    candidates,
    theme,
    themes,
    scope,
    year,
    type,
    birthUntil,
    title: birthUntil ? title : undefined,
  };
}
export async function buildCatalogues(root) {
  const read = async (name) =>
    JSON.parse(await readFile(join(root, 'api', name + '.json'), 'utf8'));
  const data = await read('corpus'),
    book = await read('presentations-en'),
    index = await read('recherche');
  const folder = join(root, 'data', 'filtres');
  await mkdir(folder, { recursive: true });
  async function save(json) {
    const hash = digest(json);
    await writeFile(join(folder, hash + '.json'), json);
    return hash;
  }
  const compressed = (value) => save(JSON.stringify(compress(value)));
  async function pack(rows) {
    const files = [];
    for (let i = 0; i < rows.length; i += blockSize * blocksPerFile) {
      let json = '[';
      const ranges = [];
      for (
        let j = i;
        j < Math.min(rows.length, i + blockSize * blocksPerFile);
        j += blockSize
      ) {
        if (ranges.length) json += ',';
        const part = JSON.stringify(compress(rows.slice(j, j + blockSize)));
        ranges.push([json.length, part.length, digest(part)]);
        json += part;
      }
      json += ']';
      files.push({ digest: await save(json), length: json.length, ranges });
    }
    return files;
  }
  function manifest(files, filters, context, offsets) {
    return compressed({
      blockSize,
      blocksPerFile,
      files,
      filters: filters.map(facets),
      context,
      offsets,
    });
  }
  const context = {
    candidates: data.candidates.map(({ id, name, withdrawnOn }) => ({
      id,
      name,
      withdrawnOn,
    })),
    themes: data.themes.map(({ id, label }) => ({ id, label })),
  };
  const translated = documentEntries(index, book);
  const search = index.map((row, i) => ({
    fr: {
      id: row.id,
      type: row.type,
      author: row.author,
      withdrawnOn: row.withdrawnOn,
      year: row.year,
      theme: row.theme,
      title: row.title,
      url: row.url,
      text: (row.summary ?? row.text).slice(0, 221),
    },
    en: translated[i],
  }));
  // A measure and its search hit share one compressed block per language.
  // Search order can differ from policy order. Keep the mapping in the
  // manifest and put all other document kinds in a shared set of files.
  const positions = new Map(
    data.measures.map((row, i) => ['mesure-' + row.id, i]),
  );
  const policies = new Map();
  const other = [];
  const fileSize = blockSize * blocksPerFile;
  const start = Math.ceil(data.measures.length / fileSize) * fileSize;
  const offsets = index.map((row, i) => {
    const position = row.type === 'mesure' ? positions.get(row.id) : undefined;
    if (position === undefined) {
      const offset = start + other.length - i;
      other.push(search[i]);
      return offset;
    }
    if (policies.has(position))
      throw Error('Fiche en double dans la recherche');
    policies.set(position, search[i]);
    return position - i;
  });
  const original = await pack(
    data.measures.map((row, i) => ({ ...row, fr: policies.get(i)?.fr })),
  );
  const english = await pack(
    proposalEntries(data, book).map((row, i) => ({
      ...row,
      en: policies.get(i)?.en,
    })),
  );
  const shared = await pack(other);
  const edition = { revision: book.sourceCommit };
  const engagements = await compressed({
    ...context,
    engagements: data.engagements.filter((row) => row.scope !== 'archive'),
  });
  return {
    mesures: await manifest(original, data.measures, context),
    'en/proposals': await manifest(english, data.measures, edition),
    recherche: await manifest(
      [...original, ...shared],
      index,
      edition,
      offsets,
    ),
    'en/search': await manifest(
      [...english, ...shared],
      index,
      edition,
      offsets,
    ),
    sources: await compressed(data.sources),
    'en/sources': await compressed(
      data.sources.map((row) => ({
        ...row,
        label: sourceTitle(row.title, 'en'),
      })),
    ),
    engagements,
    'engagements/avec-graphique': engagements,
  };
}
