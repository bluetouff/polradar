import { execFileSync } from 'node:child_process';
import definitions from '../data/economy-series.json' with { type: 'json' };
import observations from '../data/economy.json' with { type: 'json' };
import {
  economySchema,
  seriesConfigSchema,
  validateEconomy,
} from './economy.mjs';
import { latestEconomyChanges } from './economy-changes.mjs';

const dataPath = 'src/data/economy.json';
const definitionsPath = 'src/data/economy-series.json';
const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 2 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();

function* recentEconomySnapshots() {
  let revisions;
  try {
    // Read the definitions that accompanied each recorded snapshot.
    revisions = git(
      'log',
      '--first-parent',
      '-32',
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

export const economyChanges = latestEconomyChanges(
  {
    config: seriesConfigSchema.parse(definitions),
    snapshot: economySchema.parse(observations),
  },
  recentEconomySnapshots(),
);
