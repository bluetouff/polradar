import type {
  ComparisonPack,
  ComparisonRange,
} from '../lib/comparison-data-types';
import { DataEditionError } from './data-edition-error';
import { dataDigest } from './ui';

export async function readRange(
  path:
    | '/api/corpus.json'
    | '/api/presentations-en.json'
    | `/data/${'comparateur' | 'historique' | 'filtres'}/${string}.json`,
  pack: ComparisonPack | null,
  [offset, length, digest]: ComparisonRange,
  signal?: AbortSignal,
) {
  const end = offset + length - 1;
  const response = await fetch(path, {
    headers: { Range: `bytes=${offset}-${end}` },
    // A later full-text search may request the same file in full. Keep
    // partial blocks in the verified memory cache, outside the HTTP cache.
    cache: pack && !path.startsWith('/data/filtres/') ? 'default' : 'no-store',
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
      : AbortSignal.timeout(20000),
  });
  const partial = response.status === 206;
  // Development endpoints can serve the entire JSON array. Published history and filters
  // must never fall back to downloading other records.
  if (
    !partial &&
    (!pack ||
      path.startsWith('/data/filtres/') ||
      (import.meta.env.PROD && path.startsWith('/data/historique/')))
  ) {
    await response.body?.cancel();
    throw Error('Lecture partielle indisponible');
  }
  // The English export gains search terms after its policy rows at build
  // time. Its total size can change, but the verified range cannot.
  const range = response.headers.get('Content-Range') ?? '';
  const total = pack?.length ?? Number(range.split('/')[1]);
  if (
    partial
      ? !Number.isSafeInteger(total) ||
        total <= end ||
        range !== `bytes ${offset}-${end}/${total}`
      : response.status !== 200
  ) {
    await response.body?.cancel();
    throw Error('Données de comparaison indisponibles');
  }
  const bytes = await response.arrayBuffer();
  const slice = partial ? bytes : bytes.slice(offset, end + 1);
  if (
    bytes.byteLength !== (partial ? length : total) ||
    (await dataDigest(slice)) !== digest
  )
    throw new DataEditionError('Édition des données de comparaison différente');
  return new TextDecoder().decode(slice);
}
