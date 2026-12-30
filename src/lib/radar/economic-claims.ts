import { radarClaimAvailable } from '../economy-insights.mjs';
import { statements } from '../economy-data';
import { englishEconomicStatement } from '../english-economic-statements';
import { asOf } from './data';

function select(id: string) {
  const row = statements.find((item) => item.id === id);
  if (!row || !radarClaimAvailable(row, asOf)) return;
  const en = englishEconomicStatement(row);
  return en && { row, en };
}

export const spending = select('labib-depenses-publiques-2025');
export const deficit = select('juvin-deficit-2025');
export const debt = select('mercier-dette-2025');
export const hasEconomicClaims = Boolean(spending || deficit || debt);
