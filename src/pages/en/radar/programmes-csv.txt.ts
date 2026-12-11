import { englishRadarPriorities } from '../../../lib/english-radar-context';
import { asOf, sourceCommit } from '../../../lib/radar/data';
import { radarCsv } from '../../../lib/radar/publication';

export const GET = () =>
  new Response(
    radarCsv(
      [
        'Revision',
        'Cutoff date',
        'Proposal ID',
        'Version ID',
        'Topic',
        'Title',
        'Title language',
        'Source publication date',
        'Observed on',
        'Source',
      ],
      (englishRadarPriorities?.proposals ?? []).map((row) => [
        sourceCommit,
        asOf,
        row.id,
        row.versionId,
        row.theme,
        row.title,
        row.language,
        row.publication,
        row.observed,
        row.sourceUrl,
      ]),
    ),
    { headers: { 'Content-Type': 'text/csv; charset=utf-8' } },
  );
