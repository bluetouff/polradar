import { createHash, randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import {
  editionRegister,
  historyIndex,
  revisionSchema,
  verifiedEdition,
} from '../src/lib/radar/history.mjs';
import { checkPollPublication } from '../src/lib/poll-publication.mjs';

const origin = 'https://polradar.fr';
const register = 'api/radar/registre.json';
const index = 'api/radar/archives.json';
const dataset = 'api/radar/v1.json';
const fingerprint = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function fetchBounded(resource, max) {
  const response = await fetch(origin + '/' + resource, {
    redirect: 'error',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12000),
  });
  if (
    !response.ok ||
    !response.body ||
    !response.headers
      .get('content-type')
      ?.toLowerCase()
      .startsWith('application/json')
  )
    throw Error('Ressource publique du Radar indisponible : ' + resource);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > max)
      throw Error('Ressource publique du Radar hors budget : ' + resource);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function verifiedJson(bytes, expected) {
  if (typeof expected !== 'string' || fingerprint(bytes) !== expected)
    throw Error('Empreinte de l’édition Radar incohérente');
  return JSON.parse(bytes.toString('utf8'));
}

checkPollPublication();
const marker = JSON.parse(await fetchBounded('build.json', 8192));
const sha = revisionSchema.parse(marker.sourceCommit);
if (
  marker.repository !== 'bluetouff/polradar' ||
  !marker.sha256 ||
  typeof marker.sha256 !== 'object'
)
  throw Error('Édition publique du Radar non identifiée');

let history = { previous: null, entries: [] };
const hasResources = [register, index, dataset].map((path) =>
  Object.hasOwn(marker.radar ?? {}, path),
);
if (hasResources.some(Boolean)) {
  if (!hasResources.every(Boolean)) throw Error('Manifeste du Radar incomplet');
  const results = await Promise.allSettled([
    fetchBounded(register, 8 * 1024 * 1024),
    fetchBounded(index, 4 * 1024 * 1024),
  ]);
  if (results.some((result) => result.status !== 'fulfilled'))
    throw Error(
      'Lecture des deux ressources Radar nécessaire pour préserver l’historique',
    );
  const [current, archives] = results.map((result) => result.value);
  const previous = editionRegister.parse(
    verifiedJson(current, marker.radar[register]),
  );
  const entries = historyIndex.parse(
    verifiedJson(archives, marker.radar[index]),
  );
  const end = JSON.parse(await fetchBounded('build.json', 8192));
  if (
    previous.sourceCommit !== sha ||
    end.sourceCommit !== sha ||
    [register, index, dataset].some(
      (path) => end.radar?.[path] !== marker.radar[path],
    )
  )
    throw Error('L’édition publique a changé pendant le relevé Radar');
  history = {
    previous,
    entries: verifiedEdition(
      entries,
      previous,
      marker.radar[dataset],
      new Date().toISOString(),
    ),
  };
}
const file = '.cache/polradar-radar-history.json';
const temporary = file + '.' + randomUUID();
await mkdir('.cache', { recursive: true });
try {
  await writeFile(temporary, JSON.stringify(history) + '\n', { flag: 'wx' });
  await rename(temporary, file);
} finally {
  await rm(temporary, { force: true });
}
console.log('Radar : ' + history.entries.length + ' éditions vérifiées.');
