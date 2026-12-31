import { documentaryKeywords } from '../lib/search-intent';
import { compactSearchPath } from '../lib/search-inverted.mjs';
import type { SearchEntry } from '../lib/search';
import type { CataloguePage, CatalogueProgress } from './catalogue';
import { DataEditionError } from './data-edition-error';

export interface SearchWorkerRequest {
  id: number;
  fingerprint: string;
  filters: Record<string, string>;
  chartIds: Set<string>;
  page: string | number | null;
}
export type SearchWorkerResponse =
  | { id: number; progress: Exclude<CatalogueProgress, 'searching'> }
  | { id: number; failure: 'edition' | 'unavailable' }
  | { id: number; result: CataloguePage<SearchEntry> };

const idleLimit = 15000;
const jobLimit = 60000;

export function compactSearch(chartIds: Set<string>) {
  const stamp = document.querySelector<HTMLMetaElement>(
    `meta[name="polradar-data"][data-path="/${compactSearchPath}"]`,
  );
  if (!stamp) return;
  if (!/^[a-f0-9]{64}$/.test(stamp.content))
    return () =>
      Promise.reject(new DataEditionError('Empreinte de recherche invalide'));
  if (
    typeof Worker === 'undefined' ||
    typeof DecompressionStream === 'undefined'
  )
    return () => Promise.reject(Error('Index compact indisponible'));
  const fingerprint = stamp.content;
  let worker: Worker;
  let disabled: Error | undefined;
  let phase: CatalogueProgress = 'loading';
  let counter = 0;
  let watchdog: number;
  let deadline = 0;
  type Job = {
    request: SearchWorkerRequest;
    progress: (phase: CatalogueProgress) => void;
    resolve: (result: CataloguePage<SearchEntry>) => void;
    reject: (reason: Error) => void;
  };
  let active: Job | undefined;
  let queued: Job | undefined;
  function disable(failure = Error('Index compact indisponible')) {
    disabled = failure;
    window.clearTimeout(watchdog);
    worker?.terminate();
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
      job.progress(phase);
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
    worker.addEventListener('error', () => disable());
    worker.addEventListener('messageerror', () => disable());
    worker.addEventListener(
      'message',
      (event: MessageEvent<SearchWorkerResponse>) => {
        if (!active || event.data.id !== active.request.id) return;
        if ('progress' in event.data) {
          phase = event.data.progress;
          (queued ?? active).progress(phase);
          watch();
          return;
        }
        window.clearTimeout(watchdog);
        if ('failure' in event.data) {
          disable(
            event.data.failure === 'edition'
              ? new DataEditionError('Édition de recherche différente')
              : undefined,
          );
          return;
        }
        phase = 'searching';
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
  return (
    filters: URLSearchParams,
    page: string | number | null,
    progress: (phase: CatalogueProgress) => void,
  ) =>
    new Promise<CataloguePage<SearchEntry>>((resolve, reject) => {
      if (disabled) {
        reject(disabled);
        return;
      }
      try {
        if (!worker) start();
        const request = {
          id: ++counter,
          chartIds,
          fingerprint,
          filters: {
            ...Object.fromEntries(filters),
            q: documentaryKeywords(filters.get('q') ?? ''),
          },
          page,
        };
        const job = { request, progress, resolve, reject };
        if (active) {
          queued?.reject(Error('Recherche remplacée'));
          queued = job;
          job.progress(phase);
        } else run(job);
      } catch (error) {
        disable();
        reject(error);
      }
    });
}
