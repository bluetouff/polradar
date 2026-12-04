import { createHash } from 'node:crypto';
import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

export const studioArchiveLocation = 'graphiques/editions';
export const studioArchiveLimits = {
  count: 128,
  svgBytes: 1024 * 1024,
  provenanceBytes: 4096,
  totalBytes: 16 * 1024 * 1024,
};
export const studioArchiveDigest = /^[a-f0-9]{64}$/;

/** @param {string} publicDirectory */
export function studioArchiveDirectory(publicDirectory, create = false) {
  let directory = resolve(publicDirectory);
  if (!lstatSync(directory, { throwIfNoEntry: false }) && create)
    mkdirSync(directory, { recursive: true });
  for (const segment of ['', ...studioArchiveLocation.split('/')]) {
    directory = join(directory, segment);
    let stat = lstatSync(directory, { throwIfNoEntry: false });
    if (!stat && create) {
      mkdirSync(directory, { recursive: true });
      stat = lstatSync(directory);
    }
    if (!stat) return null;
    if (!stat.isDirectory()) throw Error('Répertoire d’archives invalide.');
  }
  return realpathSync(directory);
}

/** @param {string} directory */
export function studioArchives(directory) {
  const files = readdirSync(directory);
  if (files.length > studioArchiveLimits.count * 2)
    throw Error('Nombre d’éditions archivées hors budget.');
  let total = 0;
  const editions = new Map();
  const provenance = new Map();
  for (const file of files) {
    const match = /^([a-f0-9]{64})\.(svg|json)$/.exec(file);
    if (!match) throw Error('Nom d’archive invalide : ' + file);
    const [, sha256, format] = match;
    const path = join(directory, file);
    const stat = lstatSync(path);
    const limit =
      format === 'svg'
        ? studioArchiveLimits.svgBytes
        : studioArchiveLimits.provenanceBytes;
    if (!stat.isFile() || stat.size > limit)
      throw Error('Fichier d’archive invalide : ' + file);
    total += stat.size;
    if (total > studioArchiveLimits.totalBytes)
      throw Error('Taille totale des archives hors budget.');
    const content = readFileSync(path);
    if (format === 'svg') {
      if (createHash('sha256').update(content).digest('hex') !== sha256)
        throw Error('Édition existante incompatible : ' + file);
      editions.set(sha256, content);
    } else {
      const record = JSON.parse(content.toString('utf8'));
      if (
        !record ||
        record.version !== 1 ||
        record.sha256 !== sha256 ||
        typeof record.sourceCommit !== 'string' ||
        !/^[a-f0-9]{40}$/.test(record.sourceCommit) ||
        typeof record.corpusSha256 !== 'string' ||
        !studioArchiveDigest.test(record.corpusSha256) ||
        typeof record.id !== 'string' ||
        record.id.length > 100 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(record.id)
      )
        throw Error('Provenance d’archive invalide : ' + file);
      provenance.set(sha256, record);
    }
  }
  if (editions.size > studioArchiveLimits.count)
    throw Error('Nombre d’éditions archivées hors budget.');
  for (const sha256 of provenance.keys())
    if (!editions.has(sha256)) throw Error('Provenance sans édition archivée.');
  return { editions, provenance, total };
}
