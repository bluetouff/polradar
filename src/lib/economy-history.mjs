import { execFileSync } from 'node:child_process';
import definitions from '../data/economy-series.json' with { type: 'json' };
import observations from '../data/economy.json' with { type: 'json' };
import {
  economySchema,
  seriesConfigSchema,
  validateEconomy,
} from './economy.mjs';
import {
  economyRevisionHistory,
  latestEconomyChanges,
} from './economy-changes.mjs';

const dataPath = 'src/data/economy.json';
const definitionsPath = 'src/data/economy-series.json';
const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 2 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

function* trackedEconomySnapshots(options = []) {
  let revisions;
  try {
    // Read the definitions that accompanied each recorded snapshot.
    revisions = git(
      'log',
      '--first-parent',
      ...options,
      '--format=%H',
      'HEAD',
      '--',
      dataPath,
    );
  } catch {
    return;
  }
  for (const revision of revisions.split('\n').filter(Boolean)) {
    if (!/^[a-f0-9]{40}$/.test(revision)) return;
    try {
      const snapshot = economySchema.parse(
        JSON.parse(git('show', `${revision}:${dataPath}`)),
      );
      const config = seriesConfigSchema.parse(
        JSON.parse(git('show', `${revision}:${definitionsPath}`)),
      );
      if (validateEconomy(config, snapshot, []).length) return;
      yield { snapshot, config };
    } catch {
      // A missing or unreadable edition cannot serve as a comparison baseline.
      return;
    }
  }
}

const current = {
  config: seriesConfigSchema.parse(definitions),
  snapshot: economySchema.parse(observations),
};

export const economyChanges = latestEconomyChanges(
  current,
  trackedEconomySnapshots(['-32']),
);

export const economyRevisionIds = new Set(
  economyChanges?.changes
    .filter(({ kind }) => kind !== 'new')
    .map(({ definition }) => definition.id),
);

/** @type {Map<string, string>} */
export const economyNewPeriods = new Map();
for (const { definition, kind, period } of economyChanges?.changes ?? []) {
  // The comparison orders observations from the most recent period to the oldest.
  if (kind === 'new' && !economyNewPeriods.has(definition.id)) {
    economyNewPeriods.set(definition.id, period);
  }
}

export function newEconomyFigureId(id, period) {
  return `nouveau-${id}-${period}`;
}

export function economyCardId(id) {
  return `carte-${id}`;
}

export function readEconomyRevisionHistory() {
  return economyRevisionHistory(current, trackedEconomySnapshots());
}
