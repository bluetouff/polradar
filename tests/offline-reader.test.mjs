import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const worker = await readFile(
  new URL('../public/hors-ligne/worker-v1.js', import.meta.url),
  'utf8',
);
const paths = new Map([
  ['/hors-ligne/v1/', 'text/html'],
  ['/hors-ligne/lecteur-v1.js', 'text/javascript'],
  ['/hors-ligne/lecteur-v1.css', 'text/css'],
]);

function workerLifecycle(failPath, english = false) {
  const shell = english
    ? new Map([
        ['/en/offline/', 'text/html'],
        ['/en/offline/lecteur-v1.js', 'text/javascript'],
        ['/en/offline/lecteur-v1.css', 'text/css'],
      ])
    : paths;
  const handlers = new Map();
  const stored = new Map([
    ['polradar-lecteur-v1', new Map(paths)],
    ['autre-cache', new Map()],
  ]);
  const calls = [];
  const script = english
    ? worker.replace(
        "const cacheName = 'polradar-lecteur-v2';",
        "const cacheName = 'polradar-lecteur-en-v2';",
      )
    : worker;
  runInNewContext(script, {
    self: {
      location: {
        pathname: english
          ? '/en/offline/worker-v1.js'
          : '/hors-ligne/worker-v1.js',
      },
      addEventListener(name, callback) {
        handlers.set(name, callback);
      },
      skipWaiting() {
        calls.push('skipWaiting');
      },
      clients: {
        claim() {
          calls.push('claim');
        },
      },
    },
    caches: {
      async open(name) {
        if (!stored.has(name)) stored.set(name, new Map());
        const entries = stored.get(name);
        return {
          async match(path) {
            return entries.get(path);
          },
          async put(path, response) {
            entries.set(path, response);
          },
        };
      },
      async keys() {
        return [...stored.keys()];
      },
      async delete(name) {
        return stored.delete(name);
      },
    },
    async fetch(path, options) {
      assert.equal(options.credentials, 'omit');
      assert.equal(options.redirect, 'error');
      assert.ok(shell.has(path));
      return new Response(path, {
        headers: { 'Content-Type': shell.get(path) },
        status: path === failPath ? 503 : 200,
      });
    },
    AbortSignal,
    Blob,
    Headers,
    Response,
  });
  const run = (name) =>
    new Promise((resolve) => handlers.get(name)({ waitUntil: resolve }));
  return { calls, run, stored };
}

test('le cache précédent reste disponible jusqu’à l’activation du nouveau lecteur', async () => {
  const { calls, run, stored } = workerLifecycle();
  await run('install');
  assert.deepEqual(calls, ['skipWaiting']);
  assert.deepEqual(
    [...stored.get('polradar-lecteur-v1').keys()],
    [...paths.keys()],
  );
  assert.deepEqual(
    [...stored.get('polradar-lecteur-v2').keys()],
    [...paths.keys()],
  );
  await run('activate');
  assert.deepEqual(calls, ['skipWaiting', 'claim']);
  assert.deepEqual([...stored.keys()], ['autre-cache', 'polradar-lecteur-v2']);
});

test('English activation leaves the French reader cache available', async () => {
  const { run, stored } = workerLifecycle(undefined, true);
  await run('install');
  await run('activate');
  assert.ok(stored.has('polradar-lecteur-v1'));
  assert.deepEqual(
    [...stored.get('polradar-lecteur-en-v2').keys()],
    ['/en/offline/', '/en/offline/lecteur-v1.js', '/en/offline/lecteur-v1.css'],
  );
});

test('un téléchargement interrompu conserve le cache précédent', async () => {
  const { calls, run, stored } = workerLifecycle('/hors-ligne/lecteur-v1.css');
  await assert.rejects(run('install'), /Ressource du lecteur indisponible/);
  assert.deepEqual(calls, []);
  assert.deepEqual([...stored.keys()], ['polradar-lecteur-v1', 'autre-cache']);
});
