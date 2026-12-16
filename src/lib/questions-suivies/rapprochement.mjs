import { reviewDigest } from '../documentary-review.mjs';

// Les observations sur des textes et une qualification politique ont deux
// circuits distincts. Un visa sur les pièces seules ne vaut pas accord.
const qualifications = {
  precision: 'Précision',
  calendrier: 'Changement de calendrier',
  beneficiaires: 'Modification des bénéficiaires',
  financement: 'Modification du financement',
  evolution: 'Évolution substantielle',
  contradiction: 'Contradiction documentée',
  'non-comparable': 'Comparaison impossible',
};

export function empreinteLecture(dossier, paire, decision) {
  const {
    id,
    version,
    candidate,
    author,
    scope,
    qualification,
    question,
    answer,
  } = dossier;
  return reviewDigest({
    id,
    version,
    candidate,
    author,
    scope,
    qualification,
    question,
    answer,
    paire,
    decision,
  });
}

export function qualificationPolitique(dossier, paire, lectures = []) {
  if (
    dossier.status !== 'documente' ||
    dossier.qualification?.kind === 'a-relire' ||
    dossier.review === 'a-relire' ||
    !Array.isArray(lectures) ||
    lectures.length < 2
  )
    return null;
  const decision = lectures[0]?.decision;
  if (typeof decision !== 'string' || !Object.hasOwn(qualifications, decision))
    return null;
  const empreinte = empreinteLecture(dossier, paire, decision);
  const lecteurs = new Set();
  for (const avis of lectures) {
    if (
      typeof avis?.lecteur !== 'string' ||
      !/^[a-z0-9][a-z0-9-]{0,62}$/.test(avis.lecteur) ||
      lecteurs.has(avis.lecteur) ||
      avis.decision !== decision ||
      avis.empreinte !== empreinte
    )
      return null;
    lecteurs.add(avis.lecteur);
  }
  return qualifications[decision];
}

// Les segments sont rendus par Astro comme du texte, jamais comme du HTML.
export function surligner(texte, extrait) {
  const i = texte.indexOf(extrait);
  if (!extrait || i === -1 || texte.lastIndexOf(extrait) !== i)
    throw Error('Passage absent ou ambigu dans le rapprochement');
  return [texte.slice(0, i), extrait, texte.slice(i + extrait.length)];
}

export function paireDeTextes(dossier) {
  if (dossier.status !== 'documente') return null;
  const { states, qualification } = dossier;
  // Une étape collective peut s'intercaler entre deux programmes individuels.
  const avant = qualification
    ? states.find((s) => s.id === qualification.before)
    : states.at(-2);
  const apres = qualification
    ? states.find((s) => s.id === qualification.after)
    : states.at(-1);
  if (!avant || !apres || states.indexOf(avant) >= states.indexOf(apres))
    throw Error('États du rapprochement absents ou inversés');
  return { avant, apres };
}
