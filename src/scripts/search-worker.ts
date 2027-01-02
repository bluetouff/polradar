import { pageRange } from '../lib/pagination';
import {
  buildCompactSearch,
  compactSearchLimits,
  compactSearchPath,
  readCompactSearch,
  unpackSearchCatalogue,
} from '../lib/search-inverted.mjs';
import type {
  SearchWorkerRequest,
  SearchWorkerResponse,
} from './search-worker-client';
import { DataEditionError } from './data-edition-error';

const worker = self as unknown as Pick<
  Worker,
  'addEventListener' | 'postMessage'
>;

function limited(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
  progress?: () => void,
) {
  let loaded = 0;
  let nextProgress = 0;
  return stream.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        loaded += chunk.byteLength;
        if (loaded > maxBytes) throw Error('Index compact trop volumineux');
        if (progress && chunk.byteLength) {
          const now = performance.now();
          if (now >= nextProgress) {
            progress();
            nextProgress = now + 1000;
          }
        }
        controller.enqueue(chunk);
      },
    }),
  );
}

async function load(
  fingerprint: string,
  progress: (phase: 'loading' | 'preparing') => void,
) {
  const response = await fetch('/' + compactSearchPath, {
    cache: 'no-cache',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok || !response.body) throw Error('Index compact indisponible');
  const bytes = await new Response(
    limited(response.body, compactSearchLimits.compressed, () =>
      progress('loading'),
    ),
  ).arrayBuffer();
  progress('preparing');
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hex = Array.from(digest, (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  if (hex !== fingerprint)
    throw new DataEditionError('Édition de recherche différente');
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  const catalogue = await new Response(
    limited(stream, compactSearchLimits.expanded),
  ).json();
  return readCompactSearch(
    buildCompactSearch(unpackSearchCatalogue(catalogue)),
  );
}

let index: { fingerprint: string; ready: ReturnType<typeof load> } | undefined;
worker.addEventListener(
  'message',
  async (event: MessageEvent<SearchWorkerRequest>) => {
    const { id, filters, page, fingerprint } = event.data;
    try {
      if (!index) {
        index = {
          fingerprint,
          ready: load(fingerprint, (phase) => {
            worker.postMessage({
              id,
              progress: phase,
            } satisfies SearchWorkerResponse);
          }),
        };
      }
      if (index.fingerprint !== fingerprint)
        throw new DataEditionError('Édition de recherche différente');
      const select = await index.ready;
      const matches = select(filters);
      const charts = matches.filter((row) => event.data.chartIds.has(row.id));
      const rows = filters.charts === '1' ? charts : matches;
      const range = pageRange(rows.length, page);
      const totals = new Map<string, number>();
      for (const { type } of rows)
        totals.set(type, (totals.get(type) ?? 0) + 1);
      worker.postMessage({
        id,
        result: {
          rows: rows.slice(range.start, range.end).map((row) => ({
            ...row,
            text: row.text.slice(0, 221),
            // The page keeps the whole proposal when it has a reviewed chart.
            summary:
              row.type === 'mesure' ? row.summary : row.summary?.slice(0, 221),
          })),
          range,
          types: [...totals],
          chartCount: charts.length,
        },
      } satisfies SearchWorkerResponse);
    } catch (error) {
      // The page can fall back to the edition-checked public catalogue.
      worker.postMessage({
        id,
        failure: error instanceof DataEditionError ? 'edition' : 'unavailable',
      } satisfies SearchWorkerResponse);
    }
  },
);
