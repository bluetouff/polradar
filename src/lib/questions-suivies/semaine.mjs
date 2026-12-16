import { dateSchema, idSchema } from '../schema.mjs';
import { shiftDay } from '../radar/time.mjs';
import { digest } from '../radar/polls.mjs';
import { escapeXml } from '../escape-html.mjs';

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

export const rubriques = {
  corrections: 'Corrections et changements de méthode',
  reprise: 'Affirmations à réexaminer',
  engagements: 'Déclarations, programmes et votes',
  sondages: 'Sondages du premier tour',
  ouvertes: 'Questions encore ouvertes',
};

/** @param {import('../veille/contrat').Evenement[]} lignes */
function rubrique(lignes, domaine) {
  if (
    lignes.some(
      (e) => e.causes.includes('correction') || e.causes.includes('methode'),
    )
  )
    return 'corrections';
  if (lignes.some((e) => e.niveau === 'verifier')) return 'reprise';
  if (lignes.at(-1)?.etat === 'indeterminee') return 'ouvertes';
  return domaine === 'radar' ? 'sondages' : 'engagements';
}

// Sept dates civiles incluses. Une édition conservée et une reconstitution
// portant sur la même date ne sont pas deux changements.
export function preparerSemaine(registre) {
  if (registre.version !== 1) throw Error('Version de registre inconnue');
  const fin = dateSchema.parse(registre.asOf);
  const debut = shiftDay(fin, -6);
  const sujets = new Map(registre.sujets.map((s) => [s.ref, s]));
  const ids = new Set();
  const groupes = new Map();
  for (const e of registre.evenements) {
    idSchema.parse(e.id);
    dateSchema.parse(e.date);
    if (ids.has(e.id) || !sujets.has(e.ref) || e.date > fin)
      throw Error('Repère hebdomadaire incompatible');
    ids.add(e.id);
    if (e.date < debut || e.nature === 'edition') continue;
    if (!groupes.has(e.ref)) groupes.set(e.ref, []);
    groupes.get(e.ref).push(e);
  }
  const questions = [];
  for (const [ref, lignes] of groupes) {
    const { question, domaine, methode, reponse, limites, date } =
      sujets.get(ref);
    if (dateSchema.parse(date) > fin)
      throw Error('Réponse postérieure à la semaine');
    lignes.sort(
      (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    );
    questions.push({
      ref: idSchema.parse(ref),
      question,
      domaine,
      reponse,
      reserve: limites[0] ?? null,
      rubrique: rubrique(lignes, domaine),
      methode,
      reperes: lignes.map((e) => ({
        id: e.id,
        date: e.date,
        nature: e.nature,
        avant: e.avant,
        apres: e.apres,
        motif: e.motif,
        empreinte: digest(e),
      })),
    });
  }
  return {
    debut,
    fin,
    questions: questions.sort((a, b) => a.ref.localeCompare(b.ref)),
  };
}

export function lireSemaine(edition, empreinte) {
  if (!empreinte || digest(edition) !== empreinte)
    throw Error('Revue hebdomadaire modifiée ou en attente de relecture');
  const { debut, fin, questions, titre, resume } = edition;
  if (![titre, resume].every((v) => typeof v === 'string' && v.trim()))
    throw Error('Titre ou résumé de revue absent');
  if (dateSchema.parse(debut) !== shiftDay(dateSchema.parse(fin), -6))
    throw Error('Période hebdomadaire invalide');
  for (const q of questions) {
    idSchema.parse(q.ref);
    if (!Object.hasOwn(rubriques, q.rubrique) || !q.reperes.length)
      throw Error('Question hebdomadaire incomplète');
    for (const e of q.reperes) {
      idSchema.parse(e.id);
      if (dateSchema.parse(e.date) < debut || e.date > fin)
        throw Error('Repère hors de la semaine');
    }
  }
  return edition;
}

export function fluxSemaines(semaines, site) {
  const accueil = new URL('/presse/semaine/', site).href;
  const items = semaines.map(({ fin, titre, resume }) => {
    const url = accueil + dateSchema.parse(fin) + '/';
    return (
      '<item><title>' +
      escapeXml(titre) +
      '</title><link>' +
      url +
      '</link><guid isPermaLink="true">' +
      url +
      '</guid><description>' +
      escapeXml(resume) +
      '</description></item>'
    );
  });
  // La date de clôture n’est pas un horodatage de publication.
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>' +
    '<title>Polradar · La semaine de campagne</title><link>' +
    accueil +
    '</link>' +
    '<atom:link href="' +
    accueil +
    'rss.xml" rel="self" type="application/rss+xml"/>' +
    '<description>Les changements documentés dans les sondages et les engagements suivis.</description>' +
    '<language>fr</language>' +
    items.join('') +
    '</channel></rss>\n'
  );
}
