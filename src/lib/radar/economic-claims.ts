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
const chartIds = new Set(
  [spending, deficit, debt].flatMap((claim) => (claim ? [claim.row.id] : [])),
);
export const chartCount = chartIds.size;
export const hasEconomicClaims = chartCount > 0;

// Keep the same dated, translated checks in both editions of the Radar.
export const recentChecks = statements
  .flatMap((row) => {
    const date = row.statement.date;
    if (
      chartIds.has(row.id) ||
      !date ||
      date.length !== 10 ||
      date > asOf ||
      !row.reference.date ||
      row.reference.date > asOf
    )
      return [];
    const en = englishEconomicStatement(row);
    return en ? [{ date, row, en }] : [];
  })
  .sort((a, b) => b.date.localeCompare(a.date))
  .slice(0, 3);
