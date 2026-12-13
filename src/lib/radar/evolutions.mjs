import { stableId } from './polls.mjs';

export const method = 'evolutions-premier-tour-v1';
export function evolutionIndex(memory, facts) {
  const ids = new Set();
  const people = new Set(memory.candidats.map((c) => c.id));
  const proofs = new Map(memory.preuves.map((p) => [p.id, p]));
  const unique = (arr) =>
    Array.isArray(arr) && arr.length > 0 && new Set(arr).size === arr.length;
  for (const f of facts) {
    if (
      ![
        'tendance',
        'genealogie',
        'questionnaires',
        'historique',
        'duree',
      ].includes(f.theme) ||
      !/^[a-zA-Z0-9_.:-]{1,200}$/.test(f.cle) ||
      f.id !== stableId('evo', [f.theme, f.cle]) ||
      ids.has(f.id) ||
      !unique(f.preuves) ||
      f.preuves.length > 32 ||
      !f.preuves.every((id) => proofs.has(id)) ||
      f.date !==
        f.preuves
          .map((id) => proofs.get(id).publication)
          .sort()
          .at(-1) ||
      !unique(f.candidats) ||
      !f.candidats.every(
        (id) =>
          people.has(id) &&
          f.preuves.some((key) =>
            proofs.get(key).resultats.some((r) => r.id === id),
          ),
      ) ||
      ![f.etat, f.titre, f.constat, f.limite].every(
        (s) => typeof s === 'string' && s.trim() && [...s].length <= 600,
      ) ||
      (f.theme === 'historique' &&
        (!['toujours', 'parfois', 'jamais'].includes(f.frequence) ||
          !(f.observation >= f.date && f.observation <= memory.asOf)))
    )
      throw Error('Fiche d’évolution invalide ' + f.id);
    ids.add(f.id);
  }
  const doc = {
    version: 1,
    methodVersion: method,
    sourceCommit: memory.sourceCommit,
    asOf: memory.asOf,
    fiches: facts,
  };
  if (Buffer.byteLength(JSON.stringify(doc)) > 2 * 1024 * 1024)
    throw Error('Évolutions du premier tour au-delà de 2 Mio');
  return doc;
}
