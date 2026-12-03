import { documentaryKeywords } from '../lib/search-intent';
import { compactSearchPath } from '../lib/search-inverted.mjs';
import type { SearchEntry } from '../lib/search';
import type { CataloguePage } from './catalogue';

export interface SearchWorkerRequest {
  id: number;
  fingerprint: string;
  filters: Record<string, string>;
  page: string | number | null;
}
export type SearchWorkerResponse =
  | { id: number; progress: true }
  | { id: number; result: CataloguePage<SearchEntry> | null };

const idleLimit = 15000;
const jobLimit = 60000;

export function compactSearch() {
  const stamp = document.querySelector<HTMLMetaElement>(
    `meta[name="polradar-data"][data-path="/${compactSearchPath}"]`,
  );
  if (
    !stamp ||
    !/^[a-f0-9]{64}$/.test(stamp.content) ||
    typeof Worker === 'undefined' ||
    typeof DecompressionStream === 'undefined'
  )
    return;
  const fingerprint = stamp.content;
  let worker: Worker;
  let disabled = false;
  let counter = 0;
  let watchdog: number;
  let deadline = 0;
  type Job = {
    request: SearchWorkerRequest;
    resolve: (result: CataloguePage<SearchEntry>) => void;
    reject: (reason: Error) => void;
  };
  let active: Job | undefined;
  let queued: Job | undefined;
  function disable() {
    disabled = true;
    window.clearTimeout(watchdog);
    worker?.terminate();
    const failure = Error('Index compact indisponible');
    active?.reject(failure);
    queued?.reject(failure);
    active = queued = undefined;
  }
  function watch() {
    window.clearTimeout(watchdog);
    watchdog = window.setTimeout(
      disable,
      Math.max(0, Math.min(idleLimit, deadline - performance.now())),
    );
  }
  function run(job: Job) {
    active = job;
    try {
      worker.postMessage(job.request);
      deadline = performance.now() + jobLimit;
      watch();
    } catch {
      disable();
    }
  }
  function start() {
    worker = new Worker(new URL('./search-worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('error', disable);
    worker.addEventListener('messageerror', disable);
    worker.addEventListener(
      'message',
      (event: MessageEvent<SearchWorkerResponse>) => {
        if (!active || event.data.id !== active.request.id) return;
        if ('progress' in event.data) {
          watch();
          return;
        }
        window.clearTimeout(watchdog);
        if (!event.data.result) {
          disable();
          return;
        }
        active.resolve(event.data.result);
        active = undefined;
        if (queued) {
          const next = queued;
          queued = undefined;
          run(next);
        }
      },
    );
  }
  return (filters: URLSearchParams, page: string | number | null) =>
    new Promise<CataloguePage<SearchEntry>>((resolve, reject) => {
      try {
        if (disabled) throw Error('Index compact indisponible');
        if (!worker) start();
        const request = {
          id: ++counter,
          fingerprint,
          filters: {
            ...Object.fromEntries(filters),
            q: documentaryKeywords(filters.get('q') ?? ''),
          },
          page,
        };
        const job = { request, resolve, reject };
        if (active) {
          queued?.reject(Error('Recherche remplacée'));
          queued = job;
        } else run(job);
      } catch (error) {
        disable();
        reject(error);
      }
    });
}
