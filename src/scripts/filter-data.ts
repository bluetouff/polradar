import type {
  ComparisonPack,
  ComparisonRange,
} from '../lib/comparison-data-types';
import type { SearchEntry } from '../lib/search';
import type { Corpus } from '../lib/data';
import { matchesSearchFilters } from '../lib/features.mjs';
import { pageRange } from '../lib/pagination';
import { readRange } from './json-range';
import { publicData } from './ui';
import { DataEditionError } from './data-edition-error';

type File = ComparisonPack & { ranges: ComparisonRange[] };
type Index = {
  blockSize: number;
  blocksPerFile: number;
  files: File[];
  offsets?: number[];
  filters: Partial<SearchEntry>[];
  context: {
    revision?: string;
    candidates: Pick<
      Corpus['candidates'][number],
      'id' | 'name' | 'withdrawnOn'
    >[];
    themes: Pick<Corpus['themes'][number], 'id' | 'label'>[];
  };
};

const stamp = document.querySelector<HTMLMetaElement>(
  'meta[name="polradar-filter"]',
);
// The original reader remains available in development and older browsers.
export const packed = !!stamp && typeof DecompressionStream === 'function';

function path(hash: string) {
  if (!/^[a-f0-9]{64}$/.test(hash))
    throw new DataEditionError('Catalogue invalide');
  return `/data/filtres/${hash}.json` as const;
}
async function decode<T>(base64: string): Promise<T> {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).json();
}
export async function readDirectory<T>(): Promise<T> {
  const hash = stamp!.content;
  return decode<T>(await publicData<string>(path(hash), hash));
}

let pending: Promise<Index> | undefined;
export async function filterIndex(revision?: string) {
  const index = await (pending ??= readDirectory<Index>().catch((error) => {
    pending = undefined;
    throw error;
  }));
  if (revision && index.context.revision !== revision)
    throw new DataEditionError('Catalogue incompatible');
  return index;
}

const cache = new Map<string, Promise<unknown[]>>();
async function readBlock<T>(index: Index, position: number) {
  const block = Math.floor(position / index.blockSize);
  const file = index.files[Math.floor(block / index.blocksPerFile)];
  const range = file.ranges[block % index.blocksPerFile];
  const hash = range[2];
  let rows = cache.get(hash);
  if (!rows) {
    rows = readRange(path(file.digest), file, range).then((json) =>
      decode<T[]>(JSON.parse(json)),
    );
    if (cache.size >= 36) cache.delete(cache.keys().next().value!);
    cache.set(hash, rows);
    rows.catch(() => {
      if (cache.get(hash) === rows) cache.delete(hash);
    });
  }
  const blockRows = await rows;
  if (position % index.blockSize >= blockRows.length)
    throw new DataEditionError('Bloc de résultats incomplet');
  return blockRows[position % index.blockSize] as T;
}

export function selection(
  index: Index,
  filters: URLSearchParams,
  chartPositions?: Set<number>,
) {
  const options = Object.fromEntries(filters);
  const positions: number[] = [];
  const charts: number[] = [];
  const totals = new Map<string, number>();
  index.filters.forEach((row, i) => {
    if (matchesSearchFilters(row, options)) {
      const position = i + (index.offsets?.[i] ?? 0);
      if (chartPositions?.has(i)) charts.push(position);
      else if (chartPositions && options.charts === '1') return;
      positions.push(position);
      if (row.type) totals.set(row.type, (totals.get(row.type) ?? 0) + 1);
    }
  });
  return { positions, types: [...totals], charts };
}

export async function filterPage<T>(
  index: Index,
  matches: ReturnType<typeof selection>,
  page: string | number | null,
) {
  const { positions, types } = matches;
  const range = pageRange(positions.length, page);
  const rows = await Promise.all(
    positions.slice(range.start, range.end).map((i) => readBlock<T>(index, i)),
  );
  return { range, rows, types, chartCount: matches.charts.length };
}

// Free text needs all ranking fields. Explicit exports need every matching
// row in source order. Batch adjacent blocks instead of fetching them one by one.
export async function fullRows<T>(index: Index, positions?: number[]) {
  const wanted =
    positions && new Set(positions.map((i) => Math.floor(i / index.blockSize)));
  const rows: T[] = [];
  const size = index.blockSize * index.blocksPerFile;
  for (let start = 0; start < index.files.length; start += 4) {
    await Promise.all(
      index.files.slice(start, start + 4).map(async (file, n) => {
        const base = (start + n) * size;
        const needed = (j: number) =>
          !wanted || wanted.has(base / index.blockSize + j);
        if (!file.ranges.some((_, j) => needed(j))) return;
        const blocks = await publicData<string[]>(
          path(file.digest),
          file.digest,
        );
        await Promise.all(
          blocks.map(async (block, j) => {
            if (!needed(j)) return;
            const batch = await decode<T[]>(block);
            batch.forEach(
              (row, i) => (rows[base + j * index.blockSize + i] = row),
            );
          }),
        );
      }),
    );
  }
  const selected = positions ? positions.map((i) => rows[i]) : rows;
  if (
    selected.length !== (positions?.length ?? index.filters.length) ||
    selected.some((row) => row === undefined) ||
    (!positions && Object.keys(rows).length !== index.filters.length)
  )
    throw new DataEditionError('Catalogue incomplet');
  return selected;
}
