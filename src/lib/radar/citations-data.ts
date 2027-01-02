import relocatedNotices from '../../data/commission-notice-relocations.json';
import { radarCore } from './data';
import withdrawals from '../../data/radar-archive-withdrawals.json';
import originals from '../../data/radar-citations-20261215.json';
import { publicUrlSchema, dateSchema, idSchema } from '../schema.mjs';
import { commissionNoticeLink } from '../commission-notice-link.mjs';
import { analysisIndex } from './analyses';
import { explorer } from './explorer-data';
import { lienAffirmation } from './affirmations.mjs';
import {
  relire,
  ecartsLecture,
  expliquer,
  premiereBascule,
} from './citations.mjs';
import { digest } from './polls.mjs';
import { shiftDay } from './time.mjs';

// New citations get new references. Never replace the payload of a published one.
const pins = new Map([
  [
    'cite-duel-20261215',
    '5161c31990a5e13fef046f8f8bf15d1d980072aa6eabf7b5152cb4ef95d62448',
  ],
  [
    'cite-progression-20261215',
    '6d21717d76678771ad2493edbe2e026a7506ee0fc23cd5b20bff7c18c5c24a38',
  ],
  [
    'cite-deuxieme-20261215',
    '3be0f9e7906b1c1500bc019eeb874f27791f54e34f59e30c972193ba36d462e9',
  ],
]);
type Original = (typeof originals)[number]['lecture'];
export type Piece = Original['observations'][number];
export type Lecture = {
  arret: string;
  debut: string;
  methode: string;
  verdict: string;
  conclusion: string;
  limites: string[];
  effectifs: Partial<Record<string, number>>;
  observations: Piece[];
  paires: { avant: string; apres: string; ecart: number }[];
  groupes: {
    statut: string;
    instituts: {
      institut: string;
      deuxieme: string | null;
      preuves: string[];
    }[];
  }[];
};
const methods = new Map(analysisIndex.methods.map((m) => [m.id, m]));
if (
  explorer.sourceCommit !== analysisIndex.sourceCommit ||
  explorer.asOf !== analysisIndex.asOf ||
  new Set(originals.map((c) => c.ref)).size !== pins.size ||
  originals.length !== pins.size
)
  throw Error('Éditions des citations incompatibles');

function controle(l: Lecture) {
  dateSchema.parse(l.arret);
  for (const p of l.observations) {
    publicUrlSchema.parse(p.source);
    publicUrlSchema.parse(p.notice);
    if (p.fin < l.debut || p.publication > l.arret || p.fin > p.publication)
      throw Error('Observation hors de la période');
  }
  return l;
}

const currentNoticeByArchive = new Map(
  Object.values(relocatedNotices).map(({ previous, current }) => [
    previous,
    current,
  ]),
);

export function citationNoticeLink(url: string) {
  const [documentUrl] = url.split('#', 1);
  const current = currentNoticeByArchive.get(documentUrl);
  return current
    ? current + url.slice(documentUrl.length)
    : commissionNoticeLink(url);
}

function digestLecture(lecture: Lecture) {
  return digest({
    ...lecture,
    observations: lecture.observations.map((observation) => ({
      ...observation,
      source: citationNoticeLink(observation.source),
      notice: citationNoticeLink(observation.notice),
    })),
  });
}

export const citations = originals
  .filter(
    (c) =>
      !withdrawals.some((w: { id: string }) => w.id === c.edition) &&
      !radarCore.archives.some((a) => a.id === c.edition && a.withdrawal),
  )
  .map((c) => {
    const { ref, edition, question, selection } = c;
    idSchema.parse(ref);
    const empreinte = digest(c);
    if (pins.get(ref) !== empreinte) throw Error('Citation modifiée ' + ref);
    const url = '/radar/citations/' + ref + '/';
    const verification = lienAffirmation(selection);
    const origine = controle(c.lecture);
    const lire = (day: string): Lecture =>
      controle(relire(explorer, methods, selection, day));
    const actuel = lire(explorer.asOf);
    const comparaison = ecartsLecture(origine, actuel);
    const explication = expliquer(comparaison);
    const dates =
      selection.lecture === 'progression'
        ? [-35, -32, -21, -7, 0]
        : [-15, -14, -7, -5, 0];
    const jalons = dates.map((n) => lire(shiftDay(origine.arret, n)));
    if (explorer.asOf > origine.arret) jalons.push(actuel);
    const bascule = premiereBascule(
      explorer,
      methods,
      selection,
      jalons[0].arret,
      origine.arret,
    );
    const temoin: Piece | undefined = bascule?.apres.observations.find(
      (p: Piece) =>
        !selection.lecture &&
        selection.frequence === 'toujours' &&
        (p.etat === 'non' || p.etat === 'egalite') &&
        bascule.delta.entrees.includes(p.id),
    );
    const changement = bascule
      ? {
          date: bascule.date,
          avant: bascule.avant.verdict,
          apres: bascule.apres.verdict,
          explication: expliquer(bascule.delta),
          temoin,
        }
      : null;
    const relecture = jalons[dates.length - 1];
    const rectification = digestLecture(relecture) !== digestLecture(origine);
    return {
      ref,
      edition,
      empreinte,
      url,
      question,
      selection,
      verification,
      origine,
      actuel,
      comparaison,
      explication,
      jalons,
      rectification,
      changement,
    };
  });
export const indexCitations = {
  version: 1,
  sourceCommit: explorer.sourceCommit,
  asOf: explorer.asOf,
  citations,
};
