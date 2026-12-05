import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import {
  actionableSummary,
  collectionSummary,
  formatActionableSummary,
  groupOriginActions,
} from '../scripts/collection-summary.mjs';
import { families } from '../src/lib/daily-updates.mjs';

const source = {
  id: 'source',
  url: 'https://example.org/programme',
  kind: 'parti',
  published: '2026-10-10',
};

test('les alertes répétées se regroupent par éditeur et par action', () => {
  const input = Array.from({ length: 5 }, (_, i) => ({
    id: 'notice-' + i,
    domain: i % 2 ? 'example.org' : 'www.example.org',
    action: 'relancer-la-source',
  }));
  assert.deepEqual(groupOriginActions(input), [
    {
      domain: 'example.org',
      action: 'relancer-la-source',
      total: 5,
      examples: ['notice-0', 'notice-1', 'notice-2'],
    },
  ]);
});
function passage(day, status, hour = '07', attempt = 1) {
  const at = `2026-12-0${day}T${hour}:15:00Z`;
  return {
    run: String(day),
    at,
    attempt,
    sourceChecks: [{ sourceId: source.id, checkedAt: at, status }],
    rows: Object.keys(families).map((id) => ({
      id,
      checked: at,
      dataDate: '2026-11',
      lastChange: null,
      status: 'verified',
      changes: [],
      review: [],
      incidents: [],
    })),
  };
}

test('sept journées de veille distinguent incident isolé, récidive et reprise', () => {
  const week = [
    'accessible',
    'bloque',
    'indisponible',
    'accessible',
    'modifie',
    'indisponible',
    'bloque',
  ];
  const runs = week.map((status, idx) => passage(idx + 1, status));
  const actions = [
    null,
    null,
    'relancer-la-source',
    null,
    'relire-le-document',
    null,
    'relancer-la-source',
  ];
  for (const [index, run] of runs.entries()) {
    const history = runs.slice(0, index + 1).reverse();
    const { origins, families, capacity, delivery } = collectionSummary({
      history,
      sources: [source],
      now: Date.parse(run.at),
    });
    assert.equal(origins[0].action, actions[index]);
    assert.equal(origins[0].published, source.published);
    assert.equal(origins[0].attempted, run.at);
    assert.equal(families.length, 6);
    assert.equal(capacity, null);
    assert.equal(delivery, null);
  }
  const freshRetry = passage(7, 'bloque', '08', 2);
  const { origins } = collectionSummary({
    history: [freshRetry, runs[6], runs[4]],
    sources: [source],
    now: Date.parse(freshRetry.at),
  });
  assert.equal(
    origins[0].action,
    null,
    'Deux tentatives du même jour ne comptent que pour un cycle',
  );
  assert.equal(origins[0].succeeded, runs[4].at);
});

test('la synthèse conserve les révisions et ne suppose aucun état de publication', () => {
  const active = 'a'.repeat(40),
    expected = 'b'.repeat(40);
  const result = collectionSummary({
    history: [],
    sources: [source],
    now: Date.parse('2026-12-05T12:00:00Z'),
    publication: {
      depot: expected,
      site: active,
      observeLe: '2026-12-05T11:58:00Z',
    },
    capacity: {
      version: 1,
      sourceCommit: expected,
      limits: { large: { used: 9, limit: 10 }, small: { used: 3, limit: 10 } },
    },
    links: {
      version: 1,
      checks: {
        source: {
          status: 'pdf-devenu-html',
          checkedAt: '2026-12-04T11:00:00Z',
          urlSha256: createHash('sha256').update(source.url).digest('hex'),
        },
      },
    },
  });
  assert.equal(result.delivery.status, 'autre-revision-servie');
  const summary = formatActionableSummary(actionableSummary(result));
  assert.match(summary, /Lien source · pdf-devenu-html/);
  assert.match(summary, /Capacité large · 90\.0 %/);
  assert.doesNotMatch(summary, /small/);
  assert.match(summary, /Publication en retard/);
  assert.deepEqual(result.capacity, {
    revision: expected,
    budgets: [{ name: 'large', used: 9, limit: 10 }],
  });
  assert.deepEqual(result.linkIssues, [
    {
      id: source.id,
      status: 'pdf-devenu-html',
      checkedAt: '2026-12-04T11:00:00Z',
      actionable: true,
    },
  ]);
  const updated = collectionSummary({
    history: [],
    sources: [source],
    links: {
      version: 1,
      checks: {
        source: {
          status: 'indisponible',
          checkedAt: '2026-12-04T11:00:00Z',
          urlSha256: '0'.repeat(64),
        },
      },
    },
    now: Date.parse('2026-12-05T12:00:00Z'),
  });
  assert.deepEqual(
    updated.linkIssues,
    [],
    'Le changement d’URL rend l’ancienne mesure inapplicable',
  );
});
