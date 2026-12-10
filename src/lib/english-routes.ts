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
  { fr: '/reperes/', en: '/en/election-calendar/' },
  { fr: '/questions/', en: '/en/issues/' },
  { fr: '/breves/', en: '/en/briefs/' },
  { fr: '/dossiers/', en: '/en/explainers/' },
  { fr: '/recherche/', en: '/en/search/' },
  { fr: '/comparer/', en: '/en/compare/' },
  { fr: '/studio/', en: '/en/studio/' },
  { fr: '/radar/', en: '/en/radar/' },
  { fr: '/donnees/', en: '/en/data/' },
  { fr: frenchSimulatorPath, en: englishSimulatorPath },
  ...englishSimulators
    .filter(({ originalUrl }) => !originalUrl.includes('#'))
    .map(({ originalUrl: fr, url: en }) => ({ fr, en })),
];

export function languagePair(path: string) {
  const pair = pairs.find(({ fr, en }) => path === fr || path === en);
  if (pair) return pair;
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
