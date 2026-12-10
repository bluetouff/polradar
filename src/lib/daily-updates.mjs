import { z } from 'astro/zod';
export const families = {
  sondages: ['Notices de sondage', '/sondages/', 'sondages'],
  polymarket: ['Polymarket', '/marches-predictifs/', 'markets'],
  kalshi: ['Kalshi', '/marches-predictifs/', 'markets'],
  economie: ['Séries Eurostat', '/economie/', 'donnees'],
  arcom: ['Temps de parole Arcom', '/temps-de-parole/', 'microphone'],
  veille: ['Documents de campagne', '/veille/', 'veille'],
};
const scopedFamilies = {
  sondages: ['sondages'],
  arcom: ['arcom'],
  marches: ['polymarket', 'kalshi'],
  'sondages-marches': ['sondages', 'polymarket', 'kalshi'],
};
const text = z.string().min(1).max(650);
const stamp = z.iso.datetime({ offset: true });
const sourceCheck = z.strictObject({
  sourceId: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  checkedAt: stamp,
  lastSuccessAt: stamp.optional(),
  initialFingerprint: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  status: z.enum(['accessible', 'modifie', 'bloque', 'indisponible']),
});
const row = z.strictObject({
  id: z.enum(Object.keys(families)),
  checked: z.union([stamp, z.iso.date()]).nullable(),
  dataDate: text.nullable(),
  lastChange: stamp.nullable(),
  lastSuccessAt: stamp.optional(),
  status: z.enum(['verified', 'partial', 'unavailable']),
  periods: z.array(text).max(100).optional(),
  changes: z.array(text).max(1500),
  review: z.array(text).max(1500),
  incidents: z.array(text).max(1500),
});
export const dailyHistorySchema = z
  .array(
    z.strictObject({
      run: z.string().regex(/^[1-9]\d{0,15}$/),
      attempt: z.number().int().min(1),
      at: stamp,
      sourceChecks: z.array(sourceCheck).max(2000).optional(),
      scope: z
        .enum(['sondages', 'arcom', 'marches', 'sondages-marches'])
        .optional(),
      rows: z.array(row).min(1).max(Object.keys(families).length),
    }),
  )
  .max(32)
  .superRefine((history, ctx) => {
    const runs = new Set();
    let previous = Infinity;
    for (const item of history) {
      const instant = Date.parse(item.at),
        key = item.run + '/' + item.attempt;
      const expected = item.scope ? scopedFamilies[item.scope] : null;
      if (
        runs.has(key) ||
        instant > previous ||
        (expected
          ? item.rows.length !== expected.length ||
            item.rows.some(({ id }) => !expected.includes(id)) ||
            Boolean(item.sourceChecks?.length)
          : item.rows.length !== Object.keys(families).length &&
            (item.rows.length !== Object.keys(families).length - 1 ||
              item.rows.some(({ id }) => id === 'arcom'))) ||
        (item.sourceChecks &&
          (new Set(item.sourceChecks.map((c) => c.sourceId)).size !==
            item.sourceChecks.length ||
            item.sourceChecks.some(
              (c) =>
                Date.parse(c.checkedAt) > instant ||
                (c.lastSuccessAt &&
                  Date.parse(c.lastSuccessAt) > Date.parse(c.checkedAt)),
            ))) ||
        new Set(item.rows.map((r) => r.id)).size !== item.rows.length ||
        item.rows.some(
          (r) =>
            (r.lastChange && Date.parse(r.lastChange) > instant) ||
            (r.lastSuccessAt && Date.parse(r.lastSuccessAt) > instant),
        )
      )
        ctx.addIssue({
          code: 'custom',
          message: 'Chronologie ou familles du journal incohérentes',
        });
      runs.add(key);
      previous = instant;
    }
  });

/** @typedef {z.infer<typeof dailyHistorySchema>[number]} Run */

/** @param {Pick<Run, 'at'>} run @param {Pick<Run['rows'][number], 'checked'>} row */
export function collectionAttemptAt(run, row) {
  return row.checked?.includes('T') &&
    Date.parse(row.checked) <= Date.parse(run.at)
    ? row.checked
    : run.at;
}

/** @param {Run[]} runs @param {string} id */
export function lastCollectionSuccess(runs, id) {
  let latest = null;
  for (const run of runs) {
    const row = run.rows.find((entry) => entry.id === id);
    if (!row) continue;
    const success =
      row.status === 'verified'
        ? collectionAttemptAt(run, row)
        : row.lastSuccessAt;
    if (success && (!latest || Date.parse(success) > Date.parse(latest)))
      latest = success;
  }
  return latest;
}

/** @param {Run[]} runs */
export function latestCollections(runs) {
  return Object.keys(families).flatMap((id) => {
    const run = runs.find((entry) => entry.rows.some((row) => row.id === id));
    const row = run?.rows.find((entry) => entry.id === id);
    if (!run || !row) return [];
    return [
      {
        run,
        row,
        attempted: collectionAttemptAt(run, row),
        succeeded: lastCollectionSuccess(runs, id),
      },
    ];
  });
}

/** @param {z.infer<typeof sourceCheck>[]} checks */
export function sourceFreshness(checks) {
  /** @type {Map<string,{sourceId:string,checkedAt:string,status:z.infer<typeof sourceCheck>['status'],lastSuccessAt:string|null}>} */
  const result = new Map();
  for (const row of checks) {
    const old = result.get(row.sourceId);
    const success = ['accessible', 'modifie'].includes(row.status)
      ? row.checkedAt
      : (row.lastSuccessAt ?? null);
    const lastSuccessAt =
      !old?.lastSuccessAt ||
      (success && Date.parse(success) > Date.parse(old.lastSuccessAt))
        ? success
        : old.lastSuccessAt;
    const attempt =
      !old || Date.parse(row.checkedAt) > Date.parse(old.checkedAt) ? row : old;
    result.set(row.sourceId, {
      sourceId: row.sourceId,
      checkedAt: attempt.checkedAt,
      status: attempt.status,
      lastSuccessAt,
    });
  }
  return result;
}

/** @param {z.infer<typeof sourceCheck>[]} checks */
export function sourceReviewStarts(checks) {
  /** @type {Map<string, string>} */
  const pending = new Map();
  for (const check of [...checks].sort(
    (a, b) => Date.parse(a.checkedAt) - Date.parse(b.checkedAt),
  )) {
    if (check.status === 'accessible') pending.delete(check.sourceId);
    if (check.status === 'modifie' && !pending.has(check.sourceId))
      pending.set(check.sourceId, check.checkedAt);
  }
  return pending;
}
