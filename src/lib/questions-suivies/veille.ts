import { citations } from '../radar/citations-data';
import { watchDossiers, stateKey } from './dossiers';
export const watchList = [
  ...watchDossiers,
  ...citations.map(({ ref: id, url, question, actuel, rectification }) => ({
    id,
    url,
    question,
    state: stateKey(
      [actuel.methode, actuel.limites],
      [actuel.verdict, actuel.effectifs, rectification],
      [actuel.observations, actuel.paires, actuel.groupes],
    ),
  })),
];
