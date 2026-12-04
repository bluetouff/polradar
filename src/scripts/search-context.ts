const storageKey = 'polradar.search.context.v1';
const erasurePrefix = 'efface:';
const lifetime = 30 * 60_000;
const maxSteps = 8;
const maxAnswer = 64_000;
const stepPattern = /^[a-f\d-]{36}$/;
export const revisionPattern = /^[a-f\d]{40}$/;

interface SearchStep {
  at: number;
  page: number;
  filters: string;
  answer?: unknown;
  offset?: number;
  passages?: boolean;
  opened?: number[];
  scroll?: number;
}

export function searchStep() {
  const value: unknown = history.state?.searchStep;
  return typeof value === 'string' && stepPattern.test(value) ? value : '';
}

export function serializedFilters(filters: URLSearchParams) {
  const params = new URLSearchParams(filters);
  params.sort();
  return params.toString();
}

export function searchContext() {
  const steps = new Map<string, SearchStep>();
  let expiration: ReturnType<typeof setTimeout> | undefined;
  let stored: string | null | undefined;

  function prune() {
    const now = Date.now();
    for (const [key, state] of steps)
      if (state.at > now || now - state.at >= lifetime) steps.delete(key);
    while (steps.size > maxSteps) steps.delete(steps.keys().next().value!);
  }

  function scheduleExpiration() {
    clearTimeout(expiration);
    if (steps.size) {
      const first = Math.min(...[...steps.values()].map(({ at }) => at));
      expiration = setTimeout(
        persist,
        Math.max(0, first + lifetime - Date.now()),
      );
    }
  }

  function decodeSteps(raw: string | null) {
    if (!raw || raw.length >= 540_000 || raw.startsWith(erasurePrefix)) return;
    let entries: unknown;
    try {
      entries = JSON.parse(raw);
    } catch {
      return;
    }
    if (Array.isArray(entries)) {
      for (const [key, step] of entries
        .filter(Array.isArray)
        .slice(-maxSteps)) {
        if (
          typeof key === 'string' &&
          stepPattern.test(key) &&
          step &&
          Number.isSafeInteger(step.at) &&
          Number.isSafeInteger(step.page) &&
          step.page >= 1 &&
          typeof step.filters === 'string' &&
          step.filters.length <= 2600
        ) {
          steps.set(key, {
            at: step.at,
            page: step.page,
            filters: step.filters,
            answer: step.answer,
            offset:
              Number.isSafeInteger(step.offset) &&
              step.offset > 0 &&
              step.offset <= 100000
                ? step.offset
                : undefined,
            passages: step.passages === true || undefined,
            opened: Array.isArray(step.opened)
              ? step.opened.filter(Number.isSafeInteger).slice(0, 100)
              : undefined,
            scroll:
              Number.isFinite(step.scroll) && step.scroll >= 0
                ? step.scroll
                : undefined,
          });
        }
      }
    }
  }

  function synchronize() {
    let raw: string | null;
    try {
      raw = sessionStorage.getItem(storageKey);
    } catch {
      return false;
    }
    if (raw !== stored) {
      stored = raw;
      steps.clear();
      decodeSteps(raw);
      scheduleExpiration();
    }
    return true;
  }

  function write(next: string | null) {
    if (next === stored) return;
    if (next === null) sessionStorage.removeItem(storageKey);
    else sessionStorage.setItem(storageKey, next);
    stored = next;
  }

  function persist() {
    const available = synchronize();
    prune();
    scheduleExpiration();
    if (!available) return;
    try {
      if (steps.size) write(JSON.stringify([...steps]));
      else if (
        !stored?.startsWith(erasurePrefix) ||
        !stepPattern.test(stored.slice(erasurePrefix.length))
      )
        write(null);
    } catch {
      // The current page can still restore recent steps from memory.
    }
  }
  persist();

  function refresh() {
    synchronize();
    const size = steps.size;
    prune();
    if (size !== steps.size) persist();
  }

  function read(key: string) {
    refresh();
    return steps.get(key);
  }

  function remember(
    key: string,
    page: number,
    params: URLSearchParams,
    previous?: SearchStep,
  ) {
    const filters = serializedFilters(params);
    if (!filters) return;
    refresh();
    const inherited =
      previous !== undefined &&
      previous.filters === filters &&
      [...steps.values()].includes(previous);
    steps.set(key, {
      ...(inherited ? previous : {}),
      at: Date.now(),
      page,
      filters,
    });
    persist();
  }

  function saveAnswer(
    key: string,
    answer?: unknown,
    offset = 0,
    passages = false,
  ) {
    const step = read(key);
    if (!step) return;
    const revision = (answer as { revisionDuSite?: unknown } | undefined)
      ?.revisionDuSite;
    step.answer =
      typeof revision === 'string' &&
      revisionPattern.test(revision) &&
      JSON.stringify(answer).length <= maxAnswer
        ? answer
        : undefined;
    step.offset = step.answer && offset > 0 ? offset : undefined;
    step.passages = (!!step.answer && passages) || undefined;
    step.opened = undefined;
    persist();
  }

  function saveView(key: string, scroll: number, opened?: number[]) {
    const step = read(key);
    if (!step) return;
    step.scroll = scroll;
    if (opened) step.opened = opened;
    persist();
  }

  return {
    read,
    remember,
    saveAnswer,
    saveView,
    hasEntries() {
      refresh();
      return steps.size > 0;
    },
    resume() {
      // A restored document can predate an erasure in another history entry.
      stored = undefined;
      if (synchronize()) persist();
      else {
        steps.clear();
        scheduleExpiration();
      }
    },
    clear() {
      steps.clear();
      scheduleExpiration();
      try {
        // Even when the previous payload was empty, an older document with
        // unsaved in-memory steps must observe that an erasure occurred.
        write(erasurePrefix + crypto.randomUUID());
      } catch {
        try {
          sessionStorage.removeItem(storageKey);
          stored = null;
        } catch {
          // There is no shared storage available to this document.
        }
      }
    },
  };
}
