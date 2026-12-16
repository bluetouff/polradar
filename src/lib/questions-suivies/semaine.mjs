import {
  ecartsLecture,
  expliquer,
  premiereBascule,
  relire,
} from '../radar/citations.mjs';
import { verdicts } from '../radar/affirmations.mjs';
export function analyseSemaine(explorer, methods, selection, debut, fin) {
  const initial = relire(explorer, methods, selection, debut);
  const final = relire(explorer, methods, selection, fin);
  const delta = ecartsLecture(initial, final);
  const premiere = premiereBascule(explorer, methods, selection, debut, fin);
  return {
    conclusion: verdicts[final.verdict],
    evolution: expliquer(delta),
    bascule: premiere
      ? {
          date: premiere.date,
          avant: verdicts[premiere.avant.verdict],
          apres: verdicts[premiere.apres.verdict],
        }
      : null,
  };
}
