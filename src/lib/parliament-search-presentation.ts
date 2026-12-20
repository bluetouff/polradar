import { englishMentions } from './english-parliament';
import { mentionLabels } from './parliament-search-types';
import type {
  ActIndex,
  Mention,
  ParliamentaryAct,
} from './parliament-search-types';

export function actHeadings(row: ParliamentaryAct, english: boolean) {
  const full = {
    value: english ? (row.titreEn ?? row.titre) : row.titre,
    lang: english && row.titreEn ? 'en' : 'fr',
  };
  const short = english ? row.intituleEn : row.intitule;
  const useShort =
    short &&
    row.intitule !== row.titre &&
    (!row.titreEn || row.intituleEn !== row.titreEn);
  return {
    heading: useShort ? { value: short, lang: english ? 'en' : 'fr' } : full,
    full: useShort ? full : undefined,
    alternate: row.titreEn
      ? {
          value: english ? row.titre : row.titreEn,
          lang: english ? 'fr' : 'en',
          label: english ? 'Original French title' : 'Titre en anglais',
        }
      : undefined,
  };
}

export function actMention(
  [person, choice, kind]: Mention,
  institution: string,
  people: ActIndex['candidats'],
  english: boolean,
) {
  const labels = english ? englishMentions : mentionLabels;
  const intention = institution === 'parlement-europeen';
  const note = english
    ? intention
      ? 'Voting intention stated after the vote'
      : 'Voting clarification'
    : intention
      ? 'Intention déclarée après le vote'
      : 'Mise au point';
  return (
    people[person] +
    ' · ' +
    (kind === 'note' ? note + ' · ' : '') +
    (labels[choice] ?? choice)
  );
}

export function actDossier(
  value: string,
  english: boolean,
  translated: ReadonlySet<string>,
) {
  const path =
    /^\/votes\/(?:dossiers\/([a-z0-9-]+)\/)?#scrutin-([a-z0-9-]+)$/u.exec(
      value,
    );
  if (!path) throw Error('Lien de dossier parlementaire invalide');
  const [, dossier, ballot] = path;
  const localised = english && (!dossier || translated.has(dossier));
  const href = localised
    ? dossier
      ? '/en/votes/' + dossier + '/#roll-call-' + ballot
      : '/en/votes/#' + ballot
    : value;
  const label = english
    ? dossier
      ? 'Dossier and vote' + (localised ? '' : ' (French)')
      : 'View the roll call on Polradar'
    : dossier
      ? 'Dossier et scrutin'
      : 'Voir le scrutin sur Polradar';
  return { href, label, lang: localised ? 'en' : 'fr' };
}
