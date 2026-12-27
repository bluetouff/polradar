import economySeries from '../data/economy-series.json';
import { englishVoteCases } from './english-votes';
import { patrimoineProfiles } from './patrimoine.mjs';
import {
  englishSimulatorPath,
  englishSimulators,
  frenchSimulatorPath,
} from './english-simulators.mjs';

export const englishNavigation = [
  { href: '/en/candidates/', label: 'Candidates' },
  { href: '/en/issues/', label: 'Issues' },
  { href: '/en/explainers/', label: 'Explainers' },
  { href: '/en/briefs/', label: 'Briefs' },
  { href: '/en/search/', label: 'Search' },
  { href: '/en/compare/', label: 'Compare' },
  { href: '/en/studio/', label: 'Studio' },
  { href: '/en/radar/', label: 'Radar' },
  { href: englishSimulatorPath, label: 'Simulators' },
  { href: '/en/data/', label: 'Data' },
] as const;

const pairs = [
  { fr: '/', en: '/en/' },
  { fr: '/candidats/', en: '/en/candidates/' },
  { fr: '/echiquier/', en: '/en/political-atlas/' },
  { fr: '/reperes/', en: '/en/election-calendar/' },
  { fr: '/agenda/', en: '/en/campaign-agenda/' },
  { fr: '/campagne/', en: '/en/campaign/' },
  { fr: '/questions/', en: '/en/issues/' },
  { fr: '/breves/', en: '/en/briefs/' },
  { fr: '/debats/', en: '/en/debates/' },
  { fr: '/consultations/', en: '/en/consultations/' },
  { fr: '/dossiers/', en: '/en/explainers/' },
  { fr: '/recherche/', en: '/en/search/' },
  { fr: '/suivi/', en: '/en/watchlist/' },
  { fr: '/suivi/enquetes/', en: '/en/watchlist/research-folders/' },
  { fr: '/demander/', en: '/en/ask/' },
  { fr: '/themes/', en: '/en/topics/' },
  { fr: '/mesures/', en: '/en/proposals/' },
  { fr: '/engagements/', en: '/en/policy-dossiers/' },
  { fr: '/comparer/', en: '/en/compare/' },
  { fr: '/divergences/', en: '/en/policy-comparisons/' },
  { fr: '/evolution/', en: '/en/evolution/' },
  { fr: '/historique/', en: '/en/history/' },
  { fr: '/studio/', en: '/en/studio/' },
  { fr: '/radar/', en: '/en/radar/' },
  { fr: '/radar/explorer/', en: '/en/radar/explorer/' },
  { fr: '/radar/signaux/', en: '/en/radar/signals/' },
  { fr: '/radar/parcours/', en: '/en/radar/paths/' },
  { fr: '/radar/analyses/', en: '/en/radar/analysis/' },
  { fr: '/sondages/', en: '/en/polls/' },
  { fr: '/marches-predictifs/', en: '/en/prediction-markets/' },
  { fr: '/economie/', en: '/en/economy/' },
  { fr: '/economie/historique/', en: '/en/economy/history/' },
  { fr: '/economie/declarations/', en: '/en/economy/claims/' },
  { fr: '/votes/', en: '/en/votes/' },
  { fr: '/statistiques/', en: '/en/coverage/' },
  { fr: '/mises-a-jour/', en: '/en/updates/' },
  { fr: '/veille/', en: '/en/source-watch/' },
  { fr: '/sources/', en: '/en/sources/' },
  { fr: '/methode/', en: '/en/method/' },
  { fr: '/donnees/', en: '/en/data/' },
  { fr: '/api/', en: '/en/api/' },
  { fr: '/presse/', en: '/en/press/' },
  { fr: '/rubriques/', en: '/en/directory/' },
  { fr: '/mentions/', en: '/en/legal/' },
  { fr: '/mentions/confidentialite/', en: '/en/privacy/' },
  { fr: '/licences/', en: '/en/licences/' },
  { fr: '/credits-photos/', en: '/en/photo-credits/' },
  { fr: '/transparence/', en: '/en/about/' },
  { fr: '/mcp/', en: '/en/mcp/' },
  { fr: '/mcp/documentation/', en: '/en/mcp/documentation/' },
  { fr: '/mcp/statistiques/', en: '/en/mcp/statistics/' },
  { fr: '/argent-des-campagnes/', en: '/en/campaign-finance/' },
  { fr: '/budget-programmes/', en: '/en/programme-budgets/' },
  { fr: '/financements/', en: '/en/funding/' },
  { fr: '/patrimoine/', en: '/en/asset-declarations/' },
  { fr: '/temps-de-parole/', en: '/en/media-airtime/' },
  { fr: '/communes/', en: '/en/local-results/' },
  { fr: '/territoires/', en: '/en/local-indicators/' },
  { fr: frenchSimulatorPath, en: englishSimulatorPath },
  ...englishSimulators
    .filter(({ originalUrl }) => !originalUrl.includes('#'))
    .map(({ originalUrl: fr, url: en }) => ({ fr, en })),
];

export function languagePair(path: string) {
  const pair = pairs.find(({ fr, en }) => path === fr || path === en);
  if (pair) return pair;
  const person =
    /^\/(?:patrimoine|en\/asset-declarations)\/([a-z0-9-]+)\/$/.exec(path)?.[1];
  if (person && patrimoineProfiles.some(({ id }) => id === person)) {
    return {
      fr: '/patrimoine/' + person + '/',
      en: '/en/asset-declarations/' + person + '/',
    };
  }
  const series = /^\/(?:economie|en\/economy)\/([a-z0-9-]+)\/$/.exec(path)?.[1];
  if (series && economySeries.some(({ id }) => id === series)) {
    return {
      fr: '/economie/' + series + '/',
      en: '/en/economy/' + series + '/',
    };
  }
  const voteCase = /^\/(?:votes\/dossiers|en\/votes)\/([a-z0-9-]+)\/$/.exec(
    path,
  )?.[1];
  if (voteCase && englishVoteCases.some(({ id }) => id === voteCase)) {
    return {
      fr: '/votes/dossiers/' + voteCase + '/',
      en: '/en/votes/' + voteCase + '/',
    };
  }
  const candidate = /^\/(?:candidats|en\/candidates)\/([a-z0-9-]+)\/$/.exec(
    path,
  )?.[1];
  return candidate
    ? {
        fr: '/candidats/' + candidate + '/',
        en: '/en/candidates/' + candidate + '/',
      }
    : undefined;
}
