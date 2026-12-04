import positionsByTool from '../data/everyday-positions.json' with { type: 'json' };
import retirement from '../data/retirement-comparison.json' with { type: 'json' };
import { collectiveLabel } from './attribution.mjs';
import { csgScenarioPolicies } from './csg-scenarios.mjs';
import { electricityPolicies } from './electricity-tax.mjs';
import { everydayTools } from './everyday-tools.mjs';
import { householdSimulators } from './household-simulators.mjs';

/**
 * @typedef {{ measure: string, detail?: string, calculated?: boolean }} Position
 * @typedef {{ id: string, name: string, withdrawnOn?: string | null }} Candidate
 */

/**
 * @param {{
 *   candidates: Candidate[],
 *   measures: { id: string, candidate: string, theme: string, scope: string, sourceRefs: { sourceId: string }[], partyAuthor?: string | null }[],
 *   versions: { id: string, measureId: string }[]
 * }} dataset
 * @param {Map<string,string[]>} questionMeasures
 */
export function everydayCoverage(dataset, questionMeasures = new Map()) {
  const versions = new Map(dataset.versions.map((row) => [row.id, row]));
  const measures = new Map(dataset.measures.map((row) => [row.id, row]));
  const candidates = new Map(dataset.candidates.map((row) => [row.id, row]));
  const active = dataset.candidates.filter(
    (candidate) => !candidate.withdrawnOn,
  );
  const activeIds = new Set(active.map(({ id }) => id));
  const scenariosByTool = new Map(
    householdSimulators.map(({ id, alternatives }) => [
      id,
      alternatives.flatMap((row) =>
        'measure' in row
          ? [{ measure: row.measure, calculated: row.value !== null }]
          : [],
      ),
    ]),
  );
  scenariosByTool.set(
    'electricite',
    electricityPolicies.map(({ measure }) => ({ measure, calculated: true })),
  );
  scenariosByTool.set(
    'csg',
    csgScenarioPolicies.map(({ measure }) => ({
      measure: measure.split('/')[2],
      calculated: true,
    })),
  );
  scenariosByTool.set(
    'retraite',
    retirement.programmes.map(({ versionId }) => {
      const version = versions.get(versionId);
      if (!version)
        throw new Error(`Version de retraite absente : ${versionId}`);
      return { measure: version.measureId, calculated: true };
    }),
  );

  const known = new Set(everydayTools.map(({ id }) => id));
  for (const id of Object.keys(positionsByTool)) {
    if (!known.has(id)) throw new Error(`Outil du quotidien inconnu : ${id}`);
  }
  return new Map(
    everydayTools.map(({ id }) => {
      /** @type {Position[]} */
      const connected = positionsByTool[id];
      if (!Array.isArray(connected))
        throw new Error(`Couverture du quotidien absente : ${id}`);
      const scenarios = scenariosByTool.get(id) ?? [];
      const positions = [...scenarios, ...connected];
      const linked = new Set(positions.map(({ measure }) => measure));
      for (const measure of questionMeasures.get(id) ?? []) {
        const row = measures.get(measure);
        if (
          row &&
          !linked.has(measure) &&
          activeIds.has(row.candidate) &&
          row.scope !== 'archive' &&
          row.sourceRefs.length
        ) {
          positions.push({ measure });
          linked.add(measure);
        }
      }
      if (id === 'retraite') {
        for (const row of dataset.measures) {
          if (
            row.theme === 'retraites' &&
            row.scope !== 'archive' &&
            row.sourceRefs.length &&
            activeIds.has(row.candidate) &&
            !linked.has(row.id)
          ) {
            positions.push({ measure: row.id });
          }
        }
      }
      const seen = new Set();
      const documented = new Set();
      const collectives = new Set();
      for (const position of positions) {
        const { measure } = position;
        const row = measures.get(measure);
        if (
          seen.has(measure) ||
          !row?.sourceRefs.length ||
          row.scope === 'archive' ||
          !candidates.has(row.candidate)
        ) {
          throw new Error(
            `Fiche du quotidien invalide ou dupliquée : ${id} / ${measure}`,
          );
        }
        seen.add(measure);
        const author = collectiveLabel(row);
        if (author) collectives.add(author);
        else documented.add(row.candidate);
      }
      return [
        id,
        {
          positions,
          calculated: scenarios.filter(({ calculated }) => calculated).length,
          documented: active.filter(({ id }) => documented.has(id)).length,
          collectives: collectives.size,
          total: active.length,
          unlinked: active
            .filter(({ id }) => !documented.has(id))
            .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
        },
      ];
    }),
  );
}
