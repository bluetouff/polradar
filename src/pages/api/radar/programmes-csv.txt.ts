import { priorities, asOf, sourceCommit } from '../../../lib/radar/data';
import { radarCsv } from '../../../lib/radar/publication';

export const GET = () =>
  new Response(
    radarCsv(
      [
        'révision',
        'arrêté au',
        'identifiant proposition',
        'identifiant version',
        'thème',
        'titre',
        'publication source',
        'observé le',
        'source',
      ],
      (priorities?.proposals ?? []).map((row) => [
        sourceCommit,
        asOf,
        row.id,
        row.versionId,
        row.theme,
        row.title,
        row.publication,
        row.observed,
        row.sourceUrl,
      ]),
    ),
    { headers: { 'Content-Type': 'text/csv; charset=utf-8' } },
  );
