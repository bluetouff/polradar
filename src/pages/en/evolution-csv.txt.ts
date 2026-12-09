import { englishEvolution } from '../../lib/documentary-english';
import {
  englishEvidenceCsv,
  evolutionRows,
} from '../../lib/english-evidence-csv';

export const GET = () =>
  new Response(englishEvidenceCsv(evolutionRows(englishEvolution)), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
  });
