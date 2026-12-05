import { groups } from './navigation';

const labels = new Map(
  groups.flatMap(({ links }) => links.map(([url, label]) => [url, label])),
);
const linkFor = (url: string) => ({ url, label: labels.get(url)! });

export const directoryProfessionals = [
  '/donnees/',
  '/studio/',
  '/presse/',
  '/api/',
  '/mcp/',
  '/mcp/documentation/',
  '/mcp/statistiques/',
].map(linkFor);

export const directorySections = [
  {
    label: 'Questions et lieux de vie',
    links: [
      '/questions/',
      '/economie/simulateurs/',
      '/territoires/',
      '/economie/declarations/',
    ].map(linkFor),
  },
  {
    label: 'Sources et données',
    links: ['/sources/', '/methode/', '/donnees/', '/api/', '/mcp/'].map(
      linkFor,
    ),
  },
];
