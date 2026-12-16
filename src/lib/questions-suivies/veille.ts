import { citations } from '../radar/citations-data';
import { dossiers, watchDossiers, stateKey } from './dossiers';
import { parRef } from '../veille/registre';

// Conserver les trois empreintes de la première version pour les lectures
// enregistrées avant l'ajout du détail. Aucun texte n'est écrit sur l'appareil.
const empreintes = (state: string, ...groupes: unknown[]) =>
  state + '.' + stateKey(...groupes);

export const watchList = [
  ...watchDossiers.map((row) => {
    const d = dossiers.find((d) => d.id === row.id)!;
    return {
      ...row,
      radar: false,
      sections: [
        'textes',
        'mandat',
        'historique',
        ...(d.votes.length ? ['vote'] : []),
        ...(d.interventions.length ? ['parole'] : []),
      ],
      state: empreintes(
        row.state,
        [d.answer, d.qualification, d.missing],
        [d.states, d.sources],
        d.votes.map(({ source, ...v }) => [
          v,
          source.url,
          source.sha256,
          source.locator,
        ]),
        d.interventions.map(({ source, ...r }) => [
          r,
          source.url,
          source.passage,
        ]),
        d.mandate,
        d.changes,
      ),
    };
  }),
  ...citations.map(({ ref: id, url, question, actuel, rectification }) => ({
    id,
    url,
    question,
    radar: true,
    sections: [],
    state: empreintes(
      stateKey(
        [actuel.methode, actuel.limites],
        [actuel.verdict, actuel.effectifs, rectification],
        [actuel.observations, actuel.paires, actuel.groupes],
      ),
      actuel.verdict,
      rectification,
      actuel.effectifs,
      actuel.observations,
      actuel.paires,
      actuel.groupes,
    ),
  })),
].map((row) => {
  const sujet = parRef.get(row.id);
  if (!sujet) throw Error('Question absente du registre ' + row.id);
  return { ...row, reponse: sujet.reponse };
});
