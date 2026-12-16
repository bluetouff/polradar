import { creditStudioGraphic } from '../studio-rights';
import { publicationCode } from '../chart-publication';
import { escapeXml } from '../escape-html.mjs';
import { formatDate } from '../data';
import { citations } from '../radar/citations-data';
import { shiftDay } from '../radar/time.mjs';
import { lecturePresse } from './lecture-presse.mjs';
import { analyseSemaine } from './semaine.mjs';
import { explorer } from '../radar/explorer-data';
import { analysisIndex } from '../radar/analyses';

const methods = new Map(analysisIndex.methods.map((m) => [m.id, m]));
export const weekStart = shiftDay(explorer.asOf, -7);
export const weekEnd = explorer.asOf;
export const week = citations.map((c) => ({
  ref: c.ref,
  url: c.url,
  question: c.question,
  rectification: c.rectification,
  ...analyseSemaine(explorer, methods, c.selection, weekStart, weekEnd),
}));

// Ces textes d’antenne ne s’appliquent qu’aux trois éditions figées.
const formats = new Map<
  string,
  { title: string; radio: string; rows: [string, string][]; note: string[] }
>([
  [
    'cite-duel-20261215',
    {
      title: 'Mélenchon face à Lisnard',
      radio:
        'Au 15 décembre 2026, sur trente jours, Jean-Luc Mélenchon devance David Lisnard dans 38 des 44 listes communes du premier tour. Ces listes proviennent de 13 enquêtes, dont certaines testent plusieurs scénarios.',
      rows: [
        ['Mélenchon devant', 'oui'],
        ['Lisnard devant', 'inverses'],
        ['À égalité', 'egalites'],
      ],
      note: [
        '44 listes communes dans 13 enquêtes.',
        'Une enquête peut tester plusieurs listes.',
      ],
    },
  ],
  [
    'cite-progression-20261215',
    {
      title: 'Les vagues de David Lisnard',
      radio:
        'Au 15 décembre 2026, sur quatre-vingt-dix jours, le score de David Lisnard au premier tour monte dans les six comparaisons possibles. Seules 11 mesures sur 78 sont comparables. La plus récente date du 13 novembre.',
      rows: [
        ['Mesures comparées', 'comparees'],
        ['Hors comparaison', 'horsSerie'],
      ],
      note: [
        '6 hausses en 6 comparaisons.',
        'Dernière vague comparable le 13 novembre.',
      ],
    },
  ],
  [
    'cite-deuxieme-20261215',
    {
      title: 'Qui arrive deuxième ?',
      radio:
        'Au 15 décembre 2026, sur trente jours, aucune des 55 mesures du premier tour ne permet de comparer deux instituts à liste et périmètre identiques. Impossible de conclure à un accord sur la deuxième place.',
      rows: [
        ['Mesures isolées', 'isoles'],
        ['Accords établis', 'accords'],
        ['Désaccords établis', 'desaccords'],
      ],
      note: [
        'Aucun périmètre commun à deux instituts.',
        'L’unanimité reste indéterminée.',
      ],
    },
  ],
]);
export function pressKit(c: (typeof citations)[number]) {
  const format = formats.get(c.ref);
  if (!format || c.rectification) return null;
  const { title, radio, note } = format;
  const { origine } = c;
  const counts = origine.effectifs;
  const rows = format.rows.map(([label, field]): [string, number] => {
    const value =
      field === 'comparees' &&
      counts.mesures != null &&
      counts.horsSerie != null
        ? counts.mesures - counts.horsSerie
        : counts[field];
    if (value == null || !Number.isSafeInteger(value) || value < 0)
      throw Error('Effectif de citation absent ' + c.ref);
    return [label, value];
  });
  if (rows.reduce((n, [, v]) => n + v, 0) !== (counts.listes ?? counts.mesures))
    throw Error('Dénominateur de citation incompatible ' + c.ref);
  const graphic = tracer(c, title, radio, rows, note, true);
  const livePath = c.url.slice(0, -1) + '.svg';
  const code = publicationCode(
    {
      ...graphic,
      sources: [
        ...graphic.sources,
        {
          url: '/api/radar/citations.json',
          label: 'Citations et relevés (JSON)',
        },
      ],
    },
    livePath,
    c.url,
    radio,
    true,
    {
      href: c.url + '#verification',
      label: 'Vérifier cette phrase',
    },
  );
  return { graphic, code, livePath, radio };
}

type Citation = (typeof citations)[number];
export function actualisation(c: Citation) {
  const format = formats.get(c.ref);
  if (!format) return null;
  const path = '/presse/citations/' + c.ref + '/actualise.svg';
  const suspendu = c.rectification || c.actuel.methode !== c.origine.methode;
  const { rows, note } = suspendu
    ? {
        rows: [],
        note: ['Reprise suspendue.', 'Consulter la vérification de Polradar.'],
      }
    : lecturePresse(c.actuel);
  const alt = suspendu ? note.join(' ') : c.actuel.conclusion;
  const graphic = tracer(c, format.title, alt, rows, note, false);
  // Le texte de remplacement copié reste exact après le prochain calcul.
  const code = suspendu
    ? null
    : publicationCode(
        graphic,
        path,
        c.url,
        c.question +
          ' Dernière lecture disponible dans le lien de vérification.',
        false,
        {
          href: c.url + '#verification',
          label: 'Figure actualisée · vérifier cette phrase',
        },
      );
  return { graphic, path, code };
}

function tracer(
  c: Citation,
  title: string,
  alt: string,
  rows: [string, number][],
  note: string[],
  frozen: boolean,
) {
  const lecture = frozen ? c.origine : c.actuel;
  const dateLabel = formatDate(lecture.arret);
  const sources = [
    ...new Map(
      lecture.observations.map((p) => [
        p.source,
        {
          label: p.institut + ' · ' + formatDate(p.publication),
          url: p.source,
        },
      ]),
    ).values(),
  ];
  const text = (
    x: number,
    y: number,
    value: string,
    size: number,
    bold = false,
  ) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold ? 650 : 400}">${escapeXml(value)}</text>`;
  const total = rows.reduce((n, [, v]) => n + v, 0);
  return creditStudioGraphic(
    {
      width: 440,
      height: 345,
      alt,
      title,
      page: c.url,
      dateLabel,
      sources,
      svg:
        '<rect width="440" height="345" rx="10" fill="#faf8ef"/><g fill="#173746" font-family="system-ui,sans-serif">' +
        text(
          20,
          31,
          'PREMIER TOUR   /   ' +
            dateLabel +
            '   ·   ' +
            c.selection.jours +
            ' jours',
          15,
          true,
        ) +
        text(20, 71, title, 25, true) +
        rows
          .map(([label, count], i) => {
            const y = frozen ? 108 + i * 52 : 100 + i * 41;
            return (
              text(20, y, label, 18) +
              (frozen
                ? text(382, y, String(count), 21, true)
                : `<text x="416" y="${y}" text-anchor="end" font-size="20" font-weight="650">${count}</text>`) +
              `<rect x="20" y="${y + 10}" width="396" height="9" fill="#dee5e4"/><rect x="20" y="${y + 10}" width="${total ? (396 * count) / total : 0}" height="9" fill="${['#14685f', '#b4432c', '#495e7d', '#86735c'][i]}"/>`
            );
          })
          .join('') +
        text(20, 271, note[0], 17, true) +
        text(20, 299, note[1], 16) +
        text(
          20,
          327,
          frozen
            ? 'Polradar   /   ' + c.ref
            : 'Polradar   /   Lecture actualisée',
          13,
        ) +
        '</g>',
    },
    'radar',
  );
}
