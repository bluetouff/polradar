import { ecartsLecture, expliquer } from '../radar/citations.mjs';
import { shiftDay } from '../radar/time.mjs';
import { scoreOf } from '../radar/exploration.mjs';

export function statut(verdict, actualisee = false) {
  switch (verdict) {
    case 'verifie':
      return actualisee ? 'actualisee' : 'valable';
    case 'contredit':
      return 'contredite';
    case 'partiel':
      return 'nuancer';
    case 'indetermine':
      return 'indeterminee';
    default:
      throw Error('Verdict inconnu');
  }
}

// Les observations d'une série ne comprennent que les paires retenues.
// Le nombre de mesures hors série peut évoluer sans nouvelle paire.
/** @param {string|null} [candidat] */
export function variation(avant, apres, lignes = [], candidat = null) {
  const d = ecartsLecture(avant, apres);
  const causes = [];
  if (d.methodeModifiee) causes.push('methode');
  if (d.revisions.length) causes.push('correction');
  if (d.entrees.length) causes.push('enquete');
  if (d.sorties.length) causes.push('periode');
  if (d.autres.length) causes.push('document');
  const chiffres =
    JSON.stringify(avant.effectifs) !== JSON.stringify(apres.effectifs);
  if (
    !causes.length &&
    !d.verdictModifie &&
    !d.perimetreModifie &&
    !chiffres &&
    avant.conclusion === apres.conclusion
  )
    return null;
  const isoles = [avant, apres].every(
    ({ effectifs: f }) =>
      f.accords === 0 && f.desaccords === 0 && f.incertains === 0,
  );
  let motif =
    isoles && d.perimetreModifie
      ? expliquer({ ...d, perimetreModifie: false }) +
        ' Aucune comparaison entre instituts n’est possible.'
      : expliquer(d);
  const perimetre = [];
  if (candidat && apres.methode === 'progression-v1') {
    for (const r of lignes) {
      if (r.round !== 'premier' || !scoreOf(r, candidat)) continue;
      const entree =
        r.published > avant.arret &&
        r.published <= apres.arret &&
        r.end >= apres.debut &&
        r.end <= apres.arret;
      const sortie =
        r.end >= avant.debut &&
        r.end < apres.debut &&
        r.published <= avant.arret;
      if (!entree && !sortie) continue;
      const cause = entree ? 'enquete' : 'periode';
      if (!causes.includes(cause)) causes.push(cause);
      perimetre.push({
        titre:
          (entree ? 'Nouvelle liste · ' : 'Sortie de période · ') + r.institute,
        url: r.source,
        passage:
          r.title +
          ' · fin de terrain le ' +
          r.end +
          ', publication le ' +
          r.published,
      });
    }
    const entrees = perimetre.filter((p) =>
      p.titre.startsWith('Nouvelle'),
    ).length;
    const sorties = perimetre.length - entrees;
    if (perimetre.length)
      motif =
        'Mesures examinées · ' +
        entrees +
        ' entrée' +
        (entrees > 1 ? 's' : '') +
        ', ' +
        sorties +
        ' sortie' +
        (sorties > 1 ? 's' : '') +
        '. ' +
        (d.perimetreModifie
          ? 'Les comparaisons retenues changent.'
          : 'Les comparaisons retenues restent identiques.');
  }
  if (!causes.length) causes.push('document');
  const niveau =
    d.verdictModifie || d.methodeModifiee || d.revisions.length
      ? 'verifier'
      : chiffres || d.perimetreModifie || avant.conclusion !== apres.conclusion
        ? 'connaitre'
        : 'stable';
  return { causes, niveau, motif, perimetre };
}

export function jours(debut, fin, lire, recevoir) {
  if (debut > fin || shiftDay(debut, 0) !== debut || shiftDay(fin, 0) !== fin)
    throw Error('Période de veille invalide');
  let avant = lire(debut);
  for (let date = shiftDay(debut, 1); date <= fin; date = shiftDay(date, 1)) {
    const apres = lire(date);
    recevoir(avant, apres);
    avant = apres;
  }
}
