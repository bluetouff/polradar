import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  exportFollowChoices,
  followFileLimit,
  importFollowChoices,
} from '../src/lib/follow-transfer.mjs';

const choices = { candidates: ['attal'], themes: ['sante', 'retraites'] };

test('le transfert ne conserve que les choix locaux et leur ordre', () => {
  const selection = { candidates: [], themes: ['retraites', 'sante'] };
  const raw = exportFollowChoices({
    ...selection,
    lastVisit: '2026-12-05',
    note: 'Privée',
  });
  assert.deepEqual(importFollowChoices(raw, choices), selection);
  assert.deepEqual(Object.keys(JSON.parse(raw)), [
    'version',
    'candidates',
    'themes',
  ]);
});

test('le transfert refuse les fichiers inconnus, excessifs ou incohérents', () => {
  for (const raw of [
    '[{}]',
    '{"version":2,"candidates":[],"themes":[]}',
    '{"version":1,"candidates":[],"themes":["retraites","retraites"]}',
    '{"version":1,"candidates":["inconnu"],"themes":[]}',
    '{"version":1,"candidates":[],"themes":[],"__proto__":{}}',
    'é'.repeat(followFileLimit),
  ])
    assert.throws(() => importFollowChoices(raw, choices));
});
