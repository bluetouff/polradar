import { citations, type Lecture, type Piece } from '../radar/citations-data';
import { analysisIndex } from '../radar/analyses';
import { explorer } from '../radar/explorer-data';
import { relire, ecartsLecture } from '../radar/citations.mjs';
import { jours, statut, variation } from './lecture.mjs';
import type { Evenement, Sujet, PieceVeille } from './contrat';

const methods = new Map(analysisIndex.methods.map((m) => [m.id, m]));
const preuve = (o: Piece): PieceVeille => ({
  titre: o.institut + ' · ' + o.titre,
  url: o.source,
  passage: o.description + ' · publication du ' + o.publication,
});
function temoins(l: Lecture, avant?: Lecture) {
  const precedents = new Set(avant?.observations.map((p) => p.id));
  const ordre = (o: Piece) =>
    (precedents.has(o.id) ? 2 : 0) +
    (o.etat === 'non' || o.etat === 'egalite' ? 0 : 1);
  if (l.paires.length) {
    const pair = l.paires[0];
    return [pair.avant, pair.apres].map((id) =>
      preuve(l.observations.find((o) => o.id === id)!),
    );
  }
  return [...l.observations]
    .sort((a, b) => ordre(a) - ordre(b))
    .slice(0, 2)
    .map(preuve);
}

export const sujetsRadar: Sujet[] = [];
export const evenementsRadar: Evenement[] = [];
for (const c of citations) {
  const { ref, question, selection, actuel, origine, url } = c;
  const candidats = [selection.candidat, selection.adversaire].filter(
    (v): v is string => !!v,
  );
  const pieces = (l: Lecture, avant?: Lecture) => [
    ...temoins(l, avant),
    { titre: 'Périmètre et détail des calculs', url, passage: question },
  ];
  sujetsRadar.push({
    ref,
    question,
    url,
    candidats,
    domaine: 'radar',
    date: actuel.arret,
    etat: c.rectification
      ? 'indeterminee'
      : statut(actuel.verdict, origine.conclusion !== actuel.conclusion),
    reponse: actuel.conclusion,
    limites: [
      ...(c.rectification
        ? [
            'Reprise suspendue. Le calcul à la date d’origine diffère de la citation conservée.',
          ]
        : []),
      ...actuel.limites,
    ],
    pieces: pieces(actuel),
    methode:
      actuel.methode +
      ' · premier tour, ' +
      selection.jours +
      ' jours glissants',
  });
  const lire = (date: string): Lecture =>
    relire(explorer, methods, selection, date);
  jours(
    c.jalons[0].arret,
    actuel.arret,
    lire,
    (avant: Lecture, apres: Lecture) => {
      const delta = variation(
        avant,
        apres,
        explorer.rows,
        selection.candidat ?? null,
      );
      if (!delta) return;
      const ecarts = ecartsLecture(avant, apres);
      const sorties = avant.observations
        .filter((o) => ecarts.sorties.includes(o.id))
        .map((o) => ({
          ...preuve(o),
          titre: 'Sortie de période · ' + o.institut,
          passage: 'Fin de terrain le ' + o.fin + '. ' + o.description,
        }));
      const courantes = pieces(apres, avant);
      const temoinsDuJour = delta.perimetre.length
        ? [...delta.perimetre, ...courantes]
        : ecarts.entrees.length || !sorties.length
          ? [...courantes.slice(0, -1), ...sorties, courantes.at(-1)!]
          : [...sorties, ...courantes];
      evenementsRadar.push({
        id: ref + '-jour-' + apres.arret,
        ref,
        date: apres.arret,
        nature: 'reconstitution',
        niveau: delta.niveau as Evenement['niveau'],
        causes: delta.causes as Evenement['causes'],
        etat: statut(apres.verdict),
        avant: avant.conclusion,
        apres: apres.conclusion,
        motif: delta.motif,
        pieces: temoinsDuJour,
      });
    },
  );
  evenementsRadar.push({
    id: ref + '-origine',
    ref,
    date: origine.arret,
    nature: 'edition',
    edition: c.edition,
    methode:
      origine.methode +
      ' · premier tour, ' +
      selection.jours +
      ' jours glissants',
    limites: origine.limites,
    causes: ['document'],
    niveau: 'stable',
    etat: statut(origine.verdict),
    avant: null,
    apres: origine.conclusion,
    motif: 'Citation conservée dans son édition d’origine.',
    pieces: pieces(origine),
  });
  if (c.rectification) {
    const relue = lire(origine.arret);
    evenementsRadar.push({
      id: ref + '-revision-' + actuel.arret,
      ref,
      date: actuel.arret,
      nature: 'reconstitution',
      causes: [relue.methode !== origine.methode ? 'methode' : 'correction'],
      niveau: 'verifier',
      etat: 'indeterminee',
      avant: origine.conclusion,
      apres: relue.conclusion,
      motif:
        'Écart constaté au contrôle du relevé du ' +
        origine.arret +
        '. Reprise suspendue.',
      pieces: pieces(relue),
    });
  }
}
