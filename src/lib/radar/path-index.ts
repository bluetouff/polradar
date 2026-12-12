import { explorer } from './explorer-data';
import { feed } from './signals';
import reports from '../../data/radar-reports.json';
import { buildPaths } from './path-data.mjs';
import { pathCoverage } from './paths.mjs';
import { selectRows, periodStart } from './signal-model.mjs';

const doc = buildPaths(explorer, feed, reports);
// The latest publication is selected separately for each question. Break
// same-day ties by end date, then by the stable observation ID.
const recent = [...doc.paths].sort((a, b) => {
  const first = explorer.rows.find((r) => r.id === a.id)!;
  const second = explorer.rows.find((r) => r.id === b.id)!;
  return (
    second.published.localeCompare(first.published) ||
    second.end.localeCompare(first.end) ||
    a.id.localeCompare(b.id)
  );
});
export const pathData = {
  ...doc,
  coverage: {
    start: periodStart(explorer.asOf, 30),
    end: explorer.asOf,
    basis: 'fieldworkEnd',
    ...pathCoverage(selectRows(explorer, 30, 'end'), doc.paths),
  },
  graphics: ['chemins', 'ecarts'].flatMap((key) => {
    const path = recent.find((p) =>
      key === 'chemins'
        ? p.duels.length === 1
        : p.gap !== null &&
          p.second.length === 1 &&
          p.third.length === 1 &&
          p.gap > 0 &&
          p.gap <= 1,
    );
    return path
      ? [
          {
            key,
            id: path.id,
            stamp: path.stamp,
            url: '/radar/parcours/' + key + '.svg',
            check:
              '/radar/parcours/#vue=integrer&ref=' +
              path.id +
              '&empreinte=' +
              path.stamp,
          },
        ]
      : [];
  }),
};
