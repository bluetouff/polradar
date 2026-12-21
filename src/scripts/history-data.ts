import type {
  HistoryMenu,
  HistoryVersion,
  HistoryManifest,
} from '../lib/history-packs';
import { publicData } from './ui';
import { readRange } from './json-range';

const validDigest = /^[a-f0-9]{64}$/;

export async function loadMenu(comparison: HTMLElement): Promise<HistoryMenu> {
  const compressed = typeof DecompressionStream === 'function';
  const digest = compressed
    ? comparison.dataset.menuGzip
    : comparison.dataset.menu;
  if (!digest || !validDigest.test(digest)) throw Error('Menu indisponible');
  const path = `/data/historique/${digest}.json` as const;
  if (!compressed) return publicData<HistoryMenu>(path, digest);
  const base64 = await publicData<string>(path, digest);
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return new Response(
    new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')),
  ).json();
}

export async function loadVersions(
  manifest: string,
  id: string,
  signal: AbortSignal,
  english: boolean,
): Promise<HistoryVersion[]> {
  if (!validDigest.test(manifest)) throw Error('Historique indisponible');
  const { pack, ranges } = await publicData<HistoryManifest>(
    `/data/historique/${manifest}.json`,
    manifest,
  );
  signal.throwIfAborted();
  if (!validDigest.test(pack.digest) || !Object.hasOwn(ranges, id))
    throw Error('Fiche absente de cette édition');
  const range = ranges[id];
  if (!Array.isArray(range)) {
    const [original, translation] = await Promise.all([
      readRange('/api/corpus.json', null, range.original, signal),
      english && range.translation
        ? readRange(
            '/api/presentations-en.json',
            null,
            range.translation,
            signal,
          )
        : undefined,
    ]);
    const row = JSON.parse(original);
    if (row.measureId !== id) throw Error('Fiche incohérente');
    if (translation) {
      const copy = JSON.parse(translation);
      if (copy.id !== id || copy.versionId !== row.id)
        throw Error('Traduction incohérente');
      row.english = {
        title: copy.title,
        summary: copy.summary,
        href: copy.detailUrl,
      };
    }
    return [row];
  }
  const json = await readRange(
    `/data/historique/${pack.digest}.json`,
    pack,
    range,
    signal,
  );
  const versions: HistoryVersion[] = JSON.parse(json);
  if (!versions.length || versions.some((version) => version.measureId !== id))
    throw Error('Historique incohérent');
  return versions;
}
