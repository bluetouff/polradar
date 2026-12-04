import assert from 'node:assert/strict';
import test from 'node:test';
import { searchContext } from '../src/scripts/search-context.ts';

const storageKey = 'polradar.search.context.v1';
const oldKey = '11111111-1111-4111-8111-111111111111';
const newKey = '22222222-2222-4222-8222-222222222222';
const answer = { revisionDuSite: 'a'.repeat(40), donnees: { titre: 'Preuve' } };
const oldQuery = new URLSearchParams({ q: 'Une première question' });
const newQuery = new URLSearchParams({ q: 'Une nouvelle question' });

function session(t) {
  const descriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    'sessionStorage',
  );
  const storage = new Map();
  let blocked = false;
  let full = false;
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: {
      getItem(key) {
        if (blocked) throw new DOMException('Stockage refusé', 'SecurityError');
        return storage.get(key) ?? null;
      },
      setItem(key, value) {
        if (blocked || full)
          throw new DOMException('Écriture refusée', 'QuotaExceededError');
        storage.set(key, value);
      },
      removeItem(key) {
        if (blocked) throw new DOMException('Stockage refusé', 'SecurityError');
        storage.delete(key);
      },
    },
  });
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout'],
    now: 1_800_000_000_000,
  });
  t.after(() => {
    if (descriptor)
      Object.defineProperty(globalThis, 'sessionStorage', descriptor);
    else delete globalThis.sessionStorage;
  });
  return {
    get raw() {
      return storage.get(storageKey);
    },
    block() {
      blocked = true;
    },
    setFull(value) {
      full = value;
    },
  };
}

test('un document conservé ne peut plus lire ni réécrire un contexte effacé', (t) => {
  const storage = session(t);
  const previous = searchContext();
  previous.remember(oldKey, 1, oldQuery);
  previous.saveAnswer(oldKey, answer);
  const replacement = searchContext();
  replacement.clear();
  const erased = storage.raw;
  assert.ok(erased);
  assert.equal(erased.includes(oldQuery.toString()), false);

  assert.equal(previous.read(oldKey), undefined);
  previous.saveView(oldKey, 20, [0]);
  previous.saveAnswer(oldKey, answer);
  previous.resume();
  assert.equal(previous.hasEntries(), false);
  assert.equal(storage.raw, erased);
});

test('le minuteur ancien respecte l’effacement et la prochaine recherche', (t) => {
  const storage = session(t);
  const previous = searchContext();
  previous.remember(oldKey, 1, oldQuery);
  previous.saveAnswer(oldKey, answer);
  t.mock.timers.tick(60_000);

  const replacement = searchContext();
  replacement.clear();
  replacement.remember(newKey, 1, newQuery);
  const newest = storage.raw;

  t.mock.timers.tick(29 * 60_000);
  assert.equal(storage.raw, newest);
  assert.equal(previous.read(oldKey), undefined);
  assert.equal(previous.read(newKey)?.filters, newQuery.toString());

  t.mock.timers.tick(60_000);
  assert.equal(storage.raw, undefined);
  assert.equal(replacement.hasEntries(), false);
});

test('l’effacement invalide aussi les anciennes écritures gardées seulement en mémoire', (t) => {
  const storage = session(t);
  storage.setFull(true);
  const previous = searchContext();
  previous.remember(oldKey, 1, oldQuery);
  previous.saveAnswer(oldKey, answer);
  assert.equal(storage.raw, undefined);
  assert.deepEqual(previous.read(oldKey)?.answer, answer);

  storage.setFull(false);
  searchContext().clear();
  const erased = storage.raw;
  previous.saveView(oldKey, 20);
  assert.equal(storage.raw, erased);
  assert.equal(previous.read(oldKey), undefined);
});

test('le stockage refusé garde la réponse dans la page jusqu’à une reprise de document', (t) => {
  const storage = session(t);
  storage.block();
  const active = searchContext();
  active.remember(oldKey, 1, oldQuery);
  active.saveAnswer(oldKey, answer);
  active.saveView(oldKey, 20, [0]);
  assert.deepEqual(active.read(oldKey)?.answer, answer);
  assert.equal(active.read(oldKey)?.scroll, 20);

  active.resume();
  assert.equal(active.read(oldKey), undefined);
  assert.equal(active.hasEntries(), false);
});
