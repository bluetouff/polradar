import { sourceCommit } from '../../../scripts/release-revision.mjs';
import { dateSchema, idSchema, publicUrlSchema } from '../schema.mjs';
import { indexCitations } from '../radar/citations-data';
import {
  sujetsProgramme,
  evenementsProgramme,
} from '../questions-suivies/evolutions';
import { sujetsRadar, evenementsRadar } from './radar';
import type { Registre } from './contrat';

const sujets = [...sujetsRadar, ...sujetsProgramme];
const evenements = [...evenementsRadar, ...evenementsProgramme].sort(
  (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
);
const asOf = [
  indexCitations.asOf,
  ...sujets.map((s) => s.date),
  ...evenements.map((e) => e.date),
]
  .sort()
  .at(-1)!;
const refs = new Set(sujets.map((s) => s.ref));
if (
  refs.size !== sujets.length ||
  new Set(evenements.map((e) => e.id)).size !== evenements.length
)
  throw Error('Doublon dans le registre des changements');
for (const row of [...sujets, ...evenements]) {
  idSchema.parse(row.ref);
  dateSchema.parse(row.date);
  if (!refs.has(row.ref)) throw Error('Question inconnue');
  if ('id' in row) {
    idSchema.parse(row.id);
    if (!row.causes.length || !row.apres.trim() || !row.motif.trim())
      throw Error('Changement incomplet');
  }
  for (const p of row.pieces) {
    if (!p.url.startsWith('/')) publicUrlSchema.parse(p.url);
    else if (
      !/^\/[a-z0-9][a-z0-9-./_]*(?:#[a-z0-9-]+)?$/.test(p.url) ||
      p.url.includes('..')
    )
      throw Error('Lien de vérification invalide');
  }
}
export const registre: Registre = {
  version: 1,
  sourceCommit: sourceCommit ?? '',
  asOf,
  sujets,
  evenements,
};
export const parRef = new Map(sujets.map((s) => [s.ref, s]));
