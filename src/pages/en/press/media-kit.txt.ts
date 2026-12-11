import type { APIRoute } from 'astro';
import { meta } from '../../../lib/data';
import { englishDate } from '../../../lib/english';
import {
  pressAddress,
  pressDescriptionEn,
  pressFigures,
} from '../../../lib/press';

export const GET: APIRoute = () =>
  new Response(
    [
      'POLRADAR · MEDIA KIT',
      'Corpus as of ' + englishDate(meta.corpusUpdated),
      '',
      pressDescriptionEn,
      '',
      ...pressFigures.map(
        ({ labelEn, value }) => value.toLocaleString('en-GB') + ' ' + labelEn,
      ),
      'Scope and figures: https://polradar.fr/en/coverage/',
      '',
      'NEWSROOM RESOURCES',
      'Compare the statutory pension age across birth cohorts: https://polradar.fr/en/compare/retirement-age/',
      'Chart French inflation using Eurostat data: https://polradar.fr/en/economy/inflation/',
      'Check a roll-call vote: https://polradar.fr/en/votes/',
      'Logos: https://polradar.fr/marque/polradar.svg and https://polradar.fr/marque/polradar-clair.svg',
      'Method: https://polradar.fr/en/method/',
      'Website, services and data collectors: AGPL-3.0-only. Original database: ODbL 1.0. Original articles, illustrations and charts: CC BY 4.0.',
      'SDKs and external examples: MIT. Polradar name, logo and identity: rights reserved. Third-party documents and data: original licences.',
      'Credits and reuse terms: https://polradar.fr/en/licences/',
      'Dataset catalogue: https://polradar.fr/api/exports-v1.json',
      'REST API reference: https://polradar.fr/en/api/',
      'MCP client guide: https://polradar.fr/en/mcp/documentation/',
      '',
      'PARTNERSHIPS AND CORRECTIONS',
      'For a partnership, give your outlet, topic, format and proposed publication date.',
      'For a correction, include the URL, passage to check and source document.',
      'Contact: ' + pressAddress,
      'Press desk: https://polradar.fr/en/press/',
      '',
    ].join('\n'),
    { headers: { 'Content-Type': 'text/plain; charset=utf-8' } },
  );
