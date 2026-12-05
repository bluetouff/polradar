import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import {
  collectionClock,
  dataCollectionCadence,
} from '../src/lib/collection-clock.mjs';
import {
  dailyHistorySchema,
  latestCollections,
  sourceFreshness,
} from '../src/lib/daily-updates.mjs';

const parisDay = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
});
const success = new Set(['accessible', 'modifie']);
const sha = /^[a-f0-9]{40}$/;
const observationOrder = (a, b) =>
  Date.parse(b.checkedAt) - Date.parse(a.checkedAt);
const projectFile = (name) =>
  fileURLToPath(new URL('../' + name, import.meta.url));

function originCycles(checks) {
  const result = new Map();
  for (const entry of [...checks].sort(observationOrder)) {
    const day = parisDay.format(new Date(entry.checkedAt));
    const cycles = result.get(entry.sourceId) ?? new Map();
    if (!cycles.has(day)) cycles.set(day, entry.status);
    result.set(entry.sourceId, cycles);
  }
  return result;
}

export function groupOriginActions(origins) {
  const grouped = new Map();
  for (const { id, domain, action } of origins) {
    if (!action) continue;
    const publisher = domain.replace(/^www\./, '');
    const key = `${action}/${publisher}`;
    const group = grouped.get(key) ?? {
      domain: publisher,
      action,
      total: 0,
      examples: [],
    };
    group.total++;
    if (group.examples.length < 3) group.examples.push(id);
    grouped.set(key, group);
  }
  return [...grouped.values()].sort(
    (a, b) =>
      a.action.localeCompare(b.action, 'fr') ||
      b.total - a.total ||
      a.domain.localeCompare(b.domain, 'fr'),
  );
}

export function collectionSummary({
  history,
  sources,
  publication,
  capacity,
  links,
  now,
}) {
  const runs = dailyHistorySchema.parse(history);
  const families = latestCollections(runs).map(
    ({ row, run, attempted, succeeded }) => {
      const freshness = collectionClock(
        dataCollectionCadence(row.id),
        attempted,
        succeeded,
        now,
      );
      return {
        id: row.id,
        scope: run.scope ?? 'complete',
        status: row.status,
        attempted,
        succeeded,
        lastChange: row.lastChange,
        dataDate: row.dataDate,
        next: freshness.next,
        freshness: freshness.state,
        incidents: row.incidents.length,
        review: row.review.length,
      };
    },
  );
  const checks = runs.flatMap((run) => run.sourceChecks ?? []);
  const bySource = new Map(sources.map((source) => [source.id, source]));
  const schedule =
    runs.find((run) => !run.scope && run.sourceChecks?.length)?.sourceChecks ??
    [];
  const scheduled = new Set(schedule.map((check) => check.sourceId));
  const cycles = originCycles(checks);
  const origins = [...sourceFreshness(checks).values()].flatMap((check) => {
    const source = bySource.get(check.sourceId);
    if (!source || !scheduled.has(source.id)) return [];
    const cadence = 'quotidienne';
    const freshness = collectionClock(
      cadence,
      check.checkedAt,
      check.lastSuccessAt,
      now,
    );
    const recent = [...(cycles.get(check.sourceId)?.values() ?? [])].slice(
      0,
      2,
    );
    const recurring =
      recent.length === 2 && recent.every((status) => !success.has(status));
    return [
      {
        id: source.id,
        domain: new URL(source.url).hostname,
        kind: source.kind,
        cadence,
        attempted: check.checkedAt,
        succeeded: check.lastSuccessAt,
        published: source.published,
        updated: source.updated ?? null,
        status: check.status,
        next: freshness.next,
        freshness: freshness.state,
        action: recurring
          ? 'relancer-la-source'
          : check.status === 'modifie'
            ? 'relire-le-document'
            : null,
      },
    ];
  });
  const linkIssues = Object.entries(links?.checks ?? {}).flatMap(
    ([id, check]) => {
      const source = bySource.get(id);
      const checkedAt = Date.parse(check?.checkedAt);
      if (
        links?.version !== 1 ||
        !source ||
        !Number.isFinite(checkedAt) ||
        checkedAt > now ||
        check.urlSha256 !==
          createHash('sha256').update(source.url).digest('hex')
      )
        return [];
      return [
        'deplace',
        'pdf-devenu-html',
        'restreint',
        'limite',
        'indisponible',
        'incertain',
      ].includes(check.status)
        ? [
            {
              id,
              status: check.status,
              checkedAt: check.checkedAt,
              actionable:
                ['deplace', 'pdf-devenu-html'].includes(check.status) ||
                [404, 410].includes(check.httpStatus) ||
                (Number.isSafeInteger(check.echecsConsecutifs) &&
                  check.echecsConsecutifs >= 2),
            },
          ]
        : [];
    },
  );
  const budgets =
    capacity?.version === 1 && sha.test(capacity.sourceCommit)
      ? Object.entries(capacity.limits ?? {}).flatMap(([name, value]) =>
          !name.startsWith('Plus grand segment') &&
          Number.isSafeInteger(value?.used) &&
          value.used >= 0 &&
          Number.isSafeInteger(value.limit) &&
          value.limit > 0 &&
          value.used / value.limit >= 0.8
            ? [{ name, used: value.used, limit: value.limit }]
            : [],
        )
      : null;
  const delivery =
    sha.test(publication?.depot) && sha.test(publication?.site)
      ? {
          observedAt: publication.observeLe,
          expected: publication.depot,
          served: publication.site,
          status:
            publication.depot === publication.site
              ? 'activee'
              : 'autre-revision-servie',
        }
      : null;
  return {
    checkedAt: new Date(now).toISOString(),
    families,
    origins,
    linkIssues,
    linkReportAvailable: links?.version === 1,
    capacity: budgets && { revision: capacity.sourceCommit, budgets },
    delivery,
  };
}

export function actionableSummary(summary) {
  return {
    checkedAt: summary.checkedAt,
    families: summary.families.filter(
      ({ status, freshness, incidents, review }) =>
        status !== 'verified' ||
        freshness.endsWith('en-retard') ||
        incidents > 0 ||
        review > 0,
    ),
    sources: groupOriginActions(summary.origins),
    links: summary.linkIssues.filter(({ actionable }) => actionable),
    capacity: summary.capacity?.budgets ?? [],
    publication:
      summary.delivery?.status === 'autre-revision-servie'
        ? summary.delivery
        : null,
  };
}

export function formatActionableSummary(summary) {
  const label = (value) =>
    String(value).replace(/[^\p{L}\p{N}., /():-]/gu, ' ');
  const rows = [
    ...summary.families.map(
      ({ id, status, freshness, incidents, review }) =>
        `Collecte ${label(id)} · ${label(status)} · ${label(freshness)} · ${incidents} incidents, ${review} à relire`,
    ),
    ...summary.sources.map(
      ({ domain, action, total, examples }) =>
        `${action === 'relire-le-document' ? 'Relire' : 'Recontrôler'} ${label(domain)} · ${total} sources (${examples.map(label).join(', ')})`,
    ),
    ...summary.links.map(
      ({ id, status }) => `Lien ${label(id)} · ${label(status)}`,
    ),
    ...summary.capacity.map(
      ({ name, used, limit }) =>
        `Capacité ${label(name)} · ${((100 * used) / limit).toFixed(1)} % (${used} sur ${limit})`,
    ),
    ...(summary.publication
      ? [
          `Publication en retard · attendue ${label(summary.publication.expected.slice(0, 12))} · servie ${label(summary.publication.served.slice(0, 12))}`,
        ]
      : []),
  ];
  return [
    '### Veille · à traiter',
    '',
    ...(rows.length
      ? rows.map((row) => '- ' + row)
      : ['Aucun incident à traiter.']),
  ].join('\n');
}

async function localData(path, optional = false) {
  try {
    const stat = await lstat(path);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024)
      throw Error('Relevé absent, indirect ou hors limites');
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (error) {
    if (optional && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      publication: {
        type: 'string',
        default: projectFile('artifacts/etat-production.json'),
      },
      capacity: {
        type: 'string',
        default: projectFile('artifacts/site-capacity.json'),
      },
      links: {
        type: 'string',
        default: projectFile('artifacts/source-links.json'),
      },
      origins: { type: 'boolean', default: false },
      actionable: { type: 'boolean', default: false },
      markdown: { type: 'boolean', default: false },
    },
  });
  const [history, sources, publication, capacity, links] = await Promise.all([
    localData(projectFile('src/data/daily-updates.json')),
    localData(projectFile('src/data/sources.json')),
    ...[values.publication, values.capacity, values.links].map((path) =>
      localData(path, true),
    ),
  ]);
  const result = collectionSummary({
    history,
    sources,
    publication,
    capacity,
    links,
    now: Date.now(),
  });
  if (values.actionable || values.markdown) {
    const actionable = actionableSummary(result);
    console.log(
      values.markdown
        ? formatActionableSummary(actionable)
        : JSON.stringify(actionable, null, 2),
    );
    return;
  }
  const { origins, ...summary } = result;
  console.log(
    JSON.stringify(
      {
        ...summary,
        trackedOrigins: origins.length,
        originActions: groupOriginActions(origins),
        ...(values.origins ? { origins } : {}),
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
