import { integerLabel } from './communes.mjs';

export const communeLabels = {
  fr: {
    territory: '/territoires/',
    votes: (count: number) => integerLabel(count) + ' voix',
    showing: (name: string, code: string) =>
      `Résultats affichés · ${name} (${code}).`,
    incomplete: 'Le lien de cette commune est incomplet.',
    loading: 'Chargement des résultats…',
    missing:
      'Ce code Insee ne figure pas dans les résultats communaux de 2022.',
    unavailable:
      'Les résultats de cette commune sont momentanément indisponibles.',
    minimum: 'Saisissez au moins deux caractères.',
    searching: 'Recherche…',
    choose: 'Choisissez une commune.',
    empty: 'Aucune commune trouvée.',
    indexUnavailable:
      'Le répertoire des communes est momentanément indisponible.',
  },
  en: {
    territory: '/en/local-indicators/',
    votes: (count: number) =>
      integerLabel(count, 'en') + (count === 1 ? ' vote' : ' votes'),
    showing: (name: string, code: string) =>
      `Showing results for ${name} (${code}).`,
    incomplete: 'This municipality link is incomplete.',
    loading: 'Loading results…',
    missing: 'The 2022 municipal results do not include this Insee code.',
    unavailable: 'Results for this municipality are temporarily unavailable.',
    minimum: 'Enter at least two characters.',
    searching: 'Searching…',
    choose: 'Choose a municipality.',
    empty: 'No municipality found.',
    indexUnavailable: 'The municipality index is temporarily unavailable.',
  },
};
