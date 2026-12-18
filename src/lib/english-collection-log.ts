import { economy } from './economy-data';
import { labelPeriod } from './economy.mjs';
import { englishEconomy } from './english-economy';
import { englishPollScenarioTitle } from './english-poll-labels';
import { sourceTitle } from './english-source-titles';

const seriesByTitle = new Map(
  economy.map(({ id, title }) => [
    title,
    englishEconomy.find((row) => row.id === id)!.title,
  ]),
);
const fixed = new Map([
  ['Relevé désormais indisponible', 'Market data became unavailable'],
  ['Relevé de nouveau disponible', 'Market data became available again'],
  ['Données générales du marché', 'Market overview updated'],
  [
    'Relevé de la plateforme indisponible. Dernier relevé publié conservé.',
    'The platform’s data was unavailable. The last published figures were kept.',
  ],
  [
    'Relevé de la plateforme indisponible',
    'The platform’s data was unavailable',
  ],
  ['Index ou relevé indisponible', 'The index or polling data was unavailable'],
  [
    'Collecte complète indisponible. Relevé précédent conservé.',
    'The full collection was unavailable. The previous figures were kept.',
  ],
  ['Rapport de veille indisponible', 'The source check report was unavailable'],
  ['Relevés Arcom indisponibles', 'Arcom’s airtime records were unavailable'],
]);
const contracts = new Map([
  ['contrat actualisé', 'Contract updated'],
  ['nouveau contrat', 'New contract'],
  ['contrat retiré', 'Contract removed'],
]);
const airtime = new Map([
  ['Fichier mensuel', 'Monthly file'],
  ['Index annuel inaccessible', 'Annual index was inaccessible'],
]);
const access = new Map([
  ['accès bloqué', 'Access blocked'],
  ['indisponible', 'Unavailable'],
]);
const english = (text: string) => ({ text, lang: 'en' as const });

export function englishCollectionItem(family: string, value: string) {
  const translation = fixed.get(value);
  if (translation) return { label: english(translation) };

  const separator = value.lastIndexOf(' · ');
  const subject = separator >= 0 ? value.slice(0, separator) : value;
  const detail = separator >= 0 ? value.slice(separator + 3) : '';

  if (family === 'polymarket' || family === 'kalshi') {
    const status = contracts.get(detail);
    if (status) return { label: english(subject), detail: status };
  }
  if (family === 'arcom') {
    const label = airtime.get(subject);
    if (label) return { label: english(label), detail };
  }
  if (family === 'sondages') {
    if (/^Notice \d{4,6}[a-z]?$/.test(subject)) {
      if (detail === 'format non reconnu')
        return { label: english(subject), detail: 'Unrecognized format' };
      if (detail === 'téléchargement indisponible')
        return { label: english(subject), detail: 'Download unavailable' };
    }
    const notice = /^Notice (\d+) à relire$/.exec(value);
    if (notice)
      return { label: english(`Notice ${notice[1]} awaiting review`) };
    if (value.startsWith('Notice · '))
      return {
        label: sourceTitle(value.slice(9), 'en'),
        detail: 'Polling notice',
      };
    const first = subject.indexOf(' · ');
    if (first >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(detail)) {
      const scenario = englishPollScenarioTitle(subject.slice(first + 3));
      if (scenario)
        return {
          label: english(subject.slice(0, first) + ' · ' + scenario),
          detail,
        };
    }
  }
  if (
    family === 'veille' &&
    subject === 'Documents non contrôlés lors de ce passage' &&
    /^[1-9]\d*$/.test(detail)
  )
    return { label: english('Documents not checked in this run'), detail };
  if (family === 'economie') {
    const title = seriesByTitle.get(subject);
    const periods = detail.split(', ');
    if (
      title &&
      periods.every((period) =>
        /^\d{4}(?:-(?:Q[1-4]|0[1-9]|1[0-2]))?$/.test(period),
      )
    )
      return {
        label: english(title),
        detail: periods
          .map((period) => labelPeriod(period, 'en-GB'))
          .join(', '),
      };
    if (title && detail === 'période indisponible')
      return { label: english(title), detail: 'Period unavailable' };
    if (subject === 'Série indisponible')
      return {
        label: english(seriesByTitle.get(detail) ?? detail),
        detail: 'Series unavailable',
      };
  }
  if (family === 'veille') {
    const status = access.get(detail);
    return {
      label: sourceTitle(status ? subject : value, 'en'),
      detail: status,
    };
  }

  return { label: sourceTitle(value, 'en') };
}
