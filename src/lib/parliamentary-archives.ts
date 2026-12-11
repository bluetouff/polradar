import { readFileSync } from 'node:fs';
import { formatDate } from './data';
import { englishRollCallTitle } from './english-roll-call-headings.mjs';

interface Position {
  candidat: string;
  personne: string;
  vote: string | null;
  mandat: string;
  groupe: string | null;
  intentions: string[];
}
export interface ArchiveBallot {
  id: string;
  institution: 'senat' | 'parlement-europeen';
  periode: string;
  date: string;
  numero: string;
  objet: string;
  objetEn?: string;
  decision: string | null;
  pour: number;
  contre: number;
  abstentions: number;
  positions: Position[];
  misesAuPoint: { notice: string; source: string | null }[];
  textes?: string[];
  procesVerbal?: string[];
  scrutinEditorial?: string;
  totauxComptes?: string[];
  source: string;
}
interface Archive {
  version: number;
  consultation: string;
  droitsSources: Record<
    string,
    { producteur: string; licence: string; miseAJour?: string }
  >;
  sources: Record<string, string>;
  sessionsSenat: string[];
  couvertureSenat: {
    session: string;
    debut: string;
    fin: string;
    scrutinsExamines: number;
  }[];
  sessionsEurope: { date: string; decisions: number; nominaux: number }[];
  personnes: Record<string, { candidat: string; nom: string; source: string }>;
  mandats: Record<
    string,
    {
      candidat: string;
      institution: ArchiveBallot['institution'];
      debut: string;
      fin: string | null;
      legislature?: number;
      scrutinsExamines: number;
      source: string;
    }
  >;
  scrutins: ArchiveBallot[];
}
const data: Archive = JSON.parse(
  readFileSync('src/data/parlement/senat-europe.json', 'utf8'),
);
for (const ballot of data.scrutins) {
  ballot.objetEn = englishRollCallTitle(ballot.institution, ballot.objet);
}
export const { scrutins: archiveBallots, ...archiveMetadata } = data;
export const archiveGroups = [
  ...data.sessionsSenat.map((y) => ({
    id: 'senat-' + y,
    label: 'Session ' + y + '–' + (Number(y) + 1),
    institution: 'Sénat',
    source: 'https://www.senat.fr/scrutin-public/scr' + y + '.html',
    rows: archiveBallots.filter(
      (b) => b.institution === 'senat' && b.periode.startsWith(y + '-'),
    ),
  })),
  ...data.sessionsEurope.map((d) => ({
    id: 'europe-' + d.date,
    label: formatDate(d.date),
    institution: 'Parlement européen',
    source: data.sources['ep-' + d.date + '.json'],
    rows: archiveBallots.filter(
      (b) => b.institution === 'parlement-europeen' && b.date === d.date,
    ),
  })),
].sort((a, b) => b.id.localeCompare(a.id));
export const archiveIndex = {
  ...archiveMetadata,
  total: archiveBallots.length,
  lots: archiveGroups.map((g) => ({
    id: g.id,
    titre: g.label,
    institution: g.institution,
    nombre: g.rows.length,
    mentions: g.rows.reduce((a, b) => a + b.positions.length, 0),
    source: g.source,
    url: 'https://polradar.fr/api/parlement/archives/' + g.id + '.json',
  })),
};

export const archivePageSize = 30;
export const archivesByEditorialBallot = new Map(
  archiveGroups.flatMap((group) =>
    group.rows.flatMap((row, index) => {
      if (!row.scrutinEditorial) return [];
      const page = Math.floor(index / archivePageSize) + 1;
      return [
        [
          row.scrutinEditorial,
          {
            row,
            url:
              '/votes/archives/' +
              group.id +
              '/' +
              (page > 1 ? page + '/' : '') +
              '#' +
              row.id,
          },
        ] as const,
      ];
    }),
  ),
);

export const parliamentArchivePaths = () => [
  { params: { lot: undefined }, props: { groupId: null, page: 1 } },
  ...archiveGroups.flatMap((g) =>
    Array.from(
      { length: Math.max(1, Math.ceil(g.rows.length / archivePageSize)) },
      (_, p) => ({
        params: { lot: g.id + (p ? '/' + (p + 1) : '') },
        props: { groupId: g.id, page: p + 1 },
      }),
    ),
  ),
];
