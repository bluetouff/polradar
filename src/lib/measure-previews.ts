import { candidateById, measures } from './data';
import { measureEconomy } from './economy-context';

// Resolve reviewed versions once per build module, including paginated search.
export const measurePreviews = new Map(
  measures.flatMap((measure) => {
    const context = measureEconomy(measure, candidateById(measure.candidate));
    if (!context) return [];
    const version = measure.id + '-v' + measure.revision;
    return [['mesure-' + measure.id, { version, context }] as const];
  }),
);

// Both catalogue indexes keep source order, including archived records.
export const measureChartPositions = measures.flatMap((measure, index) =>
  measurePreviews.has('mesure-' + measure.id) ? [index] : [],
);
