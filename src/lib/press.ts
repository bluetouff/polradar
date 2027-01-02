import { editorialEmail } from './editorial-contact';
import { corpusCounts } from './corpus-counts.mjs';
import { dataset, formatDate } from './data';

const corpus = corpusCounts(dataset);
export const pressDate = formatDate(dataset.meta.corpusUpdated);
export const pressFigures = [
  {
    value: corpus.proposals,
    label: 'propositions de campagne ou de parti',
    labelEn: 'campaign or party proposals',
  },
  {
    value: dataset.candidates.length,
    label: 'dossiers de candidature, retraits compris',
    labelEn: 'candidate records, including withdrawals',
  },
  {
    value: dataset.sources.length,
    label: 'références documentaires',
    labelEn: 'source references',
  },
];
export const pressPublisher = {
  name: 'Olivier Laurelli',
  handle: '@bluetouff',
  url: 'https://x.com/bluetouff',
};
export const pressDescriptionDetails =
  'Il documente la présidentielle française de 2027 à partir des programmes, des scrutins nominatifs, des notices de sondage et des statistiques publiques.';
export const pressDescription = `Polradar est un site indépendant édité par ${pressPublisher.name} (${pressPublisher.handle}). ${pressDescriptionDetails}`;
export const pressAddress = editorialEmail;
export const partnerMail =
  'mailto:' +
  pressAddress +
  '?subject=' +
  encodeURIComponent('Partenariat média avec Polradar') +
  '&body=' +
  encodeURIComponent(
    'Bonjour,\n\nNotre rédaction : \nSujet et territoire : \nFormat envisagé (graphique, données ou dossier) : \nDate ou rythme de publication : \nContact : \n',
  );
export const correctionMail =
  'mailto:' +
  pressAddress +
  '?subject=' +
  encodeURIComponent('Correction documentaire pour Polradar') +
  '&body=' +
  encodeURIComponent(
    'Bonjour,\n\nLien de la fiche : \nPassage à vérifier : \nDocument ou référence : \n',
  );
export const pressNumber = (n: number) => n.toLocaleString('fr-FR');

export const pressDescriptionDetailsEn =
  'It documents the 2027 French presidential election using campaign programmes, roll-call votes, poll disclosures and public statistics.';
export const pressDescriptionEn = `Polradar is an independent website published by ${pressPublisher.name} (${pressPublisher.handle}). ${pressDescriptionDetailsEn}`;
export const englishPartnerMail =
  'mailto:' +
  pressAddress +
  '?subject=' +
  encodeURIComponent('Media partnership with Polradar') +
  '&body=' +
  encodeURIComponent(
    'Hello,\n\nNewsroom: \nTopic and area covered: \nFormat (chart, data or reporting): \nPublication date or schedule: \nContact: \n',
  );
export const englishCorrectionMail =
  'mailto:' +
  pressAddress +
  '?subject=' +
  encodeURIComponent('Correction for Polradar') +
  '&body=' +
  encodeURIComponent(
    'Hello,\n\nRecord URL: \nPassage to check: \nSource document or reference: \n',
  );
