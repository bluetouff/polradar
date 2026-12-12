import { createHash } from 'node:crypto';
import { measureChanges } from './follow-measures.mjs';
import { execFileSync } from 'node:child_process';
import {
  agendaStates,
  ballotStates,
  comparisonChanges,
  revisionChanges,
} from './follow-changes.mjs';
// These tokens already appear in shared agenda and vote links. Keep them
// independent of the Git objects used to read the historical data.
const publishedTokens = new Map([
  ['agenda 2026-11-17T23:38:10+01:00', 'fe14e840143d'],
  ['agenda 2026-11-18T10:16:34+01:00', 'cb0bbc4ab601'],
  ['agenda 2026-11-18T19:18:03+01:00', '89a0713cd773'],
  ['agenda 2026-11-19T22:59:12+01:00', '9466071acad8'],
  ['agenda 2026-11-20T00:18:31+01:00', '48ba981444d0'],
  ['agenda 2026-11-20T08:45:11+01:00', '8bc487b87ea7'],
  ['agenda 2026-11-22T11:57:15+01:00', '6a0c63072060'],
  ['agenda 2026-11-22T18:33:00+01:00', '063cb7900107'],
  ['agenda 2026-11-23T11:44:07+01:00', '166f0ef44759'],
  ['agenda 2026-11-24T13:01:24+01:00', 'b4d4cc372019'],
  ['agenda 2026-11-24T14:15:15+01:00', 'c864b10aa74a'],
  ['agenda 2026-11-24T18:32:06+01:00', 'f3a42568a0a2'],
  ['agenda 2026-11-25T00:34:56+01:00', '9096fc11984d'],
  ['agenda 2026-11-25T08:00:55+01:00', '6a99f693e882'],
  ['agenda 2026-12-06T11:46:58+01:00', '1f7a5cc23839'],
  ['agenda 2026-12-06T20:59:52+01:00', 'fe249460ee10'],
  ['agenda 2026-12-06T21:12:27+01:00', 'fae19d510174'],
  ['agenda 2026-12-09T10:49:46+01:00', 'e6a06bc6ca45'],
  ['agenda 2026-12-11T11:02:14+01:00', 'a009f14bcbad'],
  ['agenda 2026-12-11T14:58:38+01:00', 'f625f9ffb853'],
  ['vote 2026-11-18T20:47:28+01:00', '96c0d2d77db1'],
  ['vote 2026-11-19T19:31:08+01:00', 'a30f786e7398'],
  ['vote 2026-11-20T00:18:31+01:00', '48ba981444d0'],
  ['vote 2026-11-23T11:44:07+01:00', '166f0ef44759'],
  ['vote 2026-11-24T14:15:15+01:00', 'c864b10aa74a'],
]);

export function journalToken(kind, at, model) {
  return (
    publishedTokens.get(kind + ' ' + at) ??
    createHash('sha256')
      .update(JSON.stringify([kind, at, model]))
      .digest('hex')
      .slice(0, 12)
  );
}

const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
function historicalFile(sha, name) {
  return JSON.parse(git('show', sha + ':src/data/' + name + '.json'));
}
export function trackedChanges() {
  let complete;
  try {
    complete = git('rev-parse', '--is-shallow-repository') === 'false';
  } catch {
    complete = false;
  }
  if (!complete) return { complete: false, changes: [] };
  const changes = [],
    seenPairs = new Set();
  for (const [kind, file] of [
    ['agenda', 'campaign-agenda'],
    ['vote', 'legislative-votes'],
    ['evolution', 'proposal-evolution'],
  ]) {
    const log = git(
      'log',
      '--first-parent',
      '--reverse',
      '--format=%H%x09%cI',
      '--',
      'src/data/' + file + '.json',
    );
    let previous = new Map();
    for (const line of log.split('\n').filter(Boolean)) {
      const [sha, at] = line.split('\t');
      if (!/^[a-f0-9]{40}$/.test(sha) || !Number.isFinite(Date.parse(at)))
        throw Error('Révision de suivi invalide');
      const model = historicalFile(sha, file);
      if (kind === 'evolution') {
        changes.push(...comparisonChanges(model, seenPairs, at));
        continue;
      }
      const references = historicalFile(
        sha,
        kind === 'agenda' ? 'sources' : 'measures',
      );
      const byId = new Map(references.map((r) => [r.id, r]));
      const current =
        kind === 'agenda'
          ? agendaStates(model, byId)
          : ballotStates(model, byId);
      const token = journalToken(kind, at, model);
      changes.push(...revisionChanges(kind, previous, current, token, at));
      previous = current;
    }
  }
  if (new Set(changes.map((entry) => entry.id)).size !== changes.length)
    throw Error('Identifiants de suivi en double');
  return { complete: true, changes };
}
let cached;
export function followJournal(dataset) {
  if (cached) return cached;
  const { complete, changes } = trackedChanges();
  const days = new Map();
  for (const change of [...measureChanges(dataset), ...changes]) {
    const items = days.get(change.day) ?? [];
    items.push(change);
    days.set(change.day, items);
  }
  for (const entries of days.values())
    entries.sort(
      (a, b) =>
        (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0) ||
        a.id.localeCompare(b.id),
    );
  cached = { complete, days };
  return cached;
}
