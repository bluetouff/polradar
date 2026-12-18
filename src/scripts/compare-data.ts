import type {
  ComparisonChunk,
  ComparisonManifest,
  ComparisonPack,
  ComparisonRange,
  ComparisonSlice,
} from '../lib/comparison-data-types';
import { coalitionProjectDossiers } from '../lib/coalition-project';
import { DataEditionError } from './data-edition-error';
import { dataDigest, publicData } from './ui';

type Catalogue = Record<'themes' | 'questions', Record<string, string>>;
let catalogue: { digest: string; pending: Promise<Catalogue> } | undefined;
const manifests = new Map<string, Promise<ComparisonManifest>>();
const decodedChunks = new Map<string, ComparisonChunk>();

export async function comparisonManifest(
  catalogueDigest: string | undefined,
  kind: keyof Catalogue,
  subject: string,
) {
  if (!catalogueDigest || !/^[a-f0-9]{64}$/.test(catalogueDigest))
    throw new DataEditionError('Édition de comparaison absente');
  if (catalogue?.digest !== catalogueDigest) {
    catalogue = {
      digest: catalogueDigest,
      pending: publicData<Catalogue>(
        `/data/comparateur/${catalogueDigest}.json`,
        catalogueDigest,
      ).catch((error) => {
        if (catalogue?.digest === catalogueDigest) catalogue = undefined;
        throw error;
      }),
    };
  }
  const index = await catalogue.pending;
  const digest = index[kind][subject];
  if (!/^[a-f0-9]{64}$/.test(digest))
    throw new DataEditionError('Sujet de comparaison absent');
  let pending = manifests.get(digest);
  if (!pending) {
    pending = publicData<ComparisonManifest>(
      `/data/comparateur/${digest}.json`,
      digest,
    ).catch((error) => {
      manifests.delete(digest);
      throw error;
    });
    manifests.set(digest, pending);
  }
  return pending;
}

async function readChunk(
  pack: ComparisonPack,
  [offset, length, digest]: ComparisonRange,
  compressed: boolean,
  signal: AbortSignal,
) {
  const cached = decodedChunks.get(digest);
  if (cached) return cached;
  const end = offset + length - 1;
  const response = await fetch(`/data/comparateur/${pack.digest}.json`, {
    headers: { Range: `bytes=${offset}-${end}` },
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
  });
  const partial = response.status === 206;
  if (
    partial
      ? response.headers.get('Content-Range') !==
        `bytes ${offset}-${end}/${pack.length}`
      : response.status !== 200
  )
    throw Error('Données de comparaison indisponibles');
  const bytes = await response.arrayBuffer();
  const slice = partial ? bytes : bytes.slice(offset, end + 1);
  if (
    bytes.byteLength !== (partial ? length : pack.length) ||
    (await dataDigest(slice)) !== digest
  )
    throw new DataEditionError('Édition des données de comparaison différente');
  const json = new TextDecoder().decode(slice);
  const chunk: ComparisonChunk = compressed
    ? await new Response(
        new Blob([
          Uint8Array.from(atob(JSON.parse(json)), (char) => char.charCodeAt(0)),
        ])
          .stream()
          .pipeThrough(new DecompressionStream('gzip')),
      ).json()
    : JSON.parse(json);
  if (decodedChunks.size >= 24)
    decodedChunks.delete(decodedChunks.keys().next().value!);
  decodedChunks.set(digest, chunk);
  return chunk;
}

function ordered<T>(rows: [number, T][]) {
  return [...new Map(rows)].sort(([a], [b]) => a - b).map(([, row]) => row);
}

export async function comparisonData(
  manifest: ComparisonManifest,
  active: readonly string[],
  includeArchives: boolean,
  signal: AbortSignal,
) {
  const selected: ComparisonSlice[] = [];
  for (const id of active) {
    const slices = manifest.candidates[id];
    if (slices?.current) selected.push(slices.current);
    if (includeArchives && slices?.archive) selected.push(slices.archive);
  }
  if (
    manifest.shared &&
    active.some((id) => coalitionProjectDossiers.includes(id))
  )
    selected.push(manifest.shared);
  const compressed = typeof DecompressionStream === 'function';
  const format = compressed ? 'gzip' : 'plain';
  const chunks = await Promise.all(
    selected.map((slice) =>
      readChunk(manifest[format], slice[format], compressed, signal),
    ),
  );
  return {
    measures: ordered(chunks.flatMap(({ measures }) => measures)),
    versions: ordered(chunks.flatMap(({ versions }) => versions)),
    sources: ordered(chunks.flatMap(({ sources }) => sources)),
  };
}
