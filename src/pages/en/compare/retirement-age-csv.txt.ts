import { englishRetirement } from '../../../lib/documentary-english';
import {
  englishEvidenceCsv,
  pensionRows,
} from '../../../lib/english-evidence-csv';

export const GET = () =>
  new Response(englishEvidenceCsv(pensionRows(englishRetirement)), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
  });
