import { english } from './browser-copy';

const messages = new Map([
  ['Référence invalide.', 'Invalid reference.'],
  ['Adresse de source indisponible.', 'The source address is unavailable.'],
  [
    'Page hors du dossier documentaire.',
    'This page cannot be added to a research folder.',
  ],
  ['Fichier trop volumineux.', 'The file is too large.'],
  ['Fichier de dossier invalide.', 'Invalid research folder file.'],
  [
    'Version de dossier incompatible.',
    'This folder file uses an unsupported version.',
  ],
  [
    'Nombre de dossiers invalide.',
    'The number of research folders is invalid.',
  ],
  ['Dossier invalide.', 'Invalid research folder.'],
  ['Référence en double.', 'Duplicate reference.'],
  ['Donnez un nom au dossier.', 'Enter a name for the folder.'],
  [
    'Douze dossiers peuvent être conservés dans ce navigateur.',
    'This browser can hold up to twelve research folders.',
  ],
  [
    'Ce dossier a atteint 40 références.',
    'This folder already contains 40 references.',
  ],
  ['Le dossier sélectionné a été retiré.', 'The selected folder was removed.'],
  ['Ce dossier a été retiré.', 'This folder was removed.'],
  [
    'Le fichier ne contient aucun dossier.',
    'The file does not contain a research folder.',
  ],
  ['Choisissez un graphique à enregistrer.', 'Choose a chart to save.'],
]);

export function investigationError(error: unknown, fallback: string) {
  return error instanceof Error && error.name === 'Error'
    ? english
      ? (messages.get(error.message) ?? fallback)
      : error.message
    : fallback;
}
