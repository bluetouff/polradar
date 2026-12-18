import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  readFile,
  readdir,
  open,
  writeFile,
  rename,
  unlink,
} from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { z } from 'astro/zod';
import { prepareBriefDrafts } from '../src/lib/editorial-brief-drafts.mjs';
import {
  legislativeVotesSchema,
  validateLegislativeReferences,
} from '../src/lib/legislative-votes.mjs';
import {
  civilDateInParis,
  dateSchema,
  idSchema,
  publicUrlSchema,
  validateDataset,
  validateFeatures,
} from '../src/lib/schema.mjs';
import {
  editorialLead,
  editorialReviewSchema,
  editorialSections,
} from '../src/lib/editorial-reviews.mjs';
import {
  agendaSchema,
  validateVisualReferences,
} from '../src/lib/campaign-visuals.mjs';

const data = new URL('../src/data/', import.meta.url);
const catalog = JSON.parse(
  await readFile(new URL('./editorial-origins.json', import.meta.url), 'utf8'),
);
const text = (n) =>
  z
    .string()
    .max(n)
    .regex(/^[^<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]*$/u);
const published = z.strictObject({
  url: publicUrlSchema,
  title: text(220).min(2),
  date: dateSchema,
  candidates: z.array(idSchema).max(40),
  event: z
    .strictObject({
      start: z.union([dateSchema, z.iso.datetime({ offset: true })]),
      status: z.enum(['EventScheduled', 'EventCancelled', 'EventRescheduled']),
      performer: text(100).min(2),
      city: text(100),
      venue: text(180),
    })
    .nullable(),
});
const mediaSource = {
  source: idSchema,
  url: publicUrlSchema,
  title: text(220).min(2),
  published: dateSchema.nullable(),
  candidates: z.array(idSchema).max(40),
};
const input = z.strictObject({
  scope: z.enum(['annonces', 'complete']).optional(),
  checkedAt: z.iso.datetime({ offset: true }),
  since: dateSchema,
  media: z
    .strictObject({
      replays: z
        .array(
          z.strictObject({
            ...mediaSource,
            broadcastDate: dateSchema.nullable(),
          }),
        )
        .max(30),
      reports: z
        .array(
          z.strictObject({
            ...mediaSource,
            published: dateSchema,
            status: z.enum(['reprogramme', 'reporte']),
            previousDate: dateSchema.nullable(),
            newDate: dateSchema.nullable(),
          }),
        )
        .max(30),
    })
    .optional(),
  queries: z
    .array(
      z.strictObject({
        id: idSchema,
        count: z.number().int().min(0).max(150).nullable(),
        engine: z.enum(['google', 'bing']).nullable(),
        leads: z.array(editorialLead).max(2),
      }),
    )
    .max(500),
  checks: z
    .array(
      z.strictObject({
        source: idSchema,
        ok: z.boolean(),
        issues: z
          .array(
            z.enum([
              'flux-indisponible',
              'article-indisponible',
              'limite-editeur',
            ]),
          )
          .max(3)
          .optional(),
        url: publicUrlSchema.nullable(),
        publications: z.array(published).max(8),
        proposals: z
          .array(
            z.strictObject({
              number: z.number().int().min(1).max(999),
              title: text(170).min(2),
            }),
          )
          .max(65),
      }),
    )
    .min(1)
    .max(1000),
});
const stamp = (s) => createHash('sha256').update(s).digest('hex').slice(0, 20);
const fold = (s) =>
  s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const host = (s) => new URL(s).hostname.replace(/^www\./, '');
const byPath = (a) => [...new Map(a.map((x) => [x.path, x])).values()];
const sameKeys = (a, b) =>
  a.length === b.size &&
  new Set(a).size === a.length &&
  a.every((k) => b.has(k));
const sharedHosts = new Set([
  'x.com',
  'twitter.com',
  'youtube.com',
  'youtu.be',
  'facebook.com',
  'instagram.com',
  'linkedin.com',
  'drive.google.com',
  'docs.google.com',
  'assets.nationbuilder.com',
]);
const articleQueryKeys = new Set([
  'p',
  'page_id',
  'article',
  'id_article',
  'id',
  'lang',
]);
const frenchDate = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function permittedArticle(address, origin) {
  const url = new URL(address);
  return (
    host(address) === host(origin.url) &&
    !sharedHosts.has(host(address)) &&
    !url.port &&
    !url.hash &&
    !/%2f|%5c|%0a|%0d/i.test(url.pathname) &&
    (!origin.pathPrefix || url.pathname.startsWith(origin.pathPrefix)) &&
    [...url.searchParams.keys()].every((key) => articleQueryKeys.has(key))
  );
}

function recordSource(db, origin, article, day) {
  const existing = db.sources.find((s) => s.url === article.url);
  if (existing) return existing;
  const id = 'ed-src-' + stamp(article.url);
  if (db.sources.some((s) => s.id === id))
    throw Error('Collision de référence');
  const entry = {
    id,
    title: article.title,
    url: article.url,
    publisher: host(article.url),
    kind: origin.kind,
    published: article.date,
    checked: day,
    watch: false,
  };
  db.sources.push(entry);
  return entry;
}

function publishCampaignMedia(
  db,
  report,
  config,
  checks,
  people,
  day,
  refs,
  changes,
) {
  const extraOrigins = new Map(
    (config.reviewOrigins ?? []).map((origin) => [origin.id, origin]),
  );
  const peopleIds = new Set(people.map(({ id }) => id));
  const dateLabel = (date) => frenchDate.format(new Date(date + 'T12:00:00Z'));
  for (const [type, rows] of Object.entries(report.media)) {
    const replay = type === 'replays';
    for (const row of rows) {
      const origin =
        extraOrigins.get(row.source) ??
        (checks.get(row.source)
          ? db.sources.find(({ id }) => id === row.source)
          : undefined);
      if (
        !origin ||
        !['campagne', 'parti', 'institution', 'presse'].includes(origin.kind) ||
        !permittedArticle(row.url, origin) ||
        new Set(row.candidates).size !== row.candidates.length ||
        row.candidates.some((id) => !peopleIds.has(id)) ||
        row.published > day ||
        row.broadcastDate > day ||
        ![row.published, row.broadcastDate].some(
          (date) => date && date >= report.since,
        ) ||
        (!replay &&
          ((row.status === 'reprogramme') !== Boolean(row.newDate) ||
            (row.newDate &&
              (row.newDate < row.published ||
                row.newDate === row.previousDate))))
      )
        throw Error('Replay ou report non rattaché à une publication vérifiée');

      const date = row.published ?? row.broadcastDate;
      const ref = recordSource(
        db,
        origin,
        { ...row, date: row.published },
        day,
      );
      refs.add(ref.id);
      const subject = fold(row.title);
      const id =
        (replay ? 'replay-' : 'report-') +
        stamp(row.url + (replay ? '' : '#' + subject));
      const prior = db.events.find((event) => event.id === id);
      const equivalent = db.events.some(
        (event) =>
          event.id !== id &&
          event.kind === 'past' &&
          event.sources.includes(ref.id) &&
          (replay ||
            ((fold(event.title) + ' ').includes(subject + ' ') &&
              (event.date === date ||
                event.date === row.newDate ||
                event.eventDate === row.newDate))),
      );
      if (equivalent || (prior && prior.date > date)) continue;
      if (replay && !prior) {
        const counterpart = db.sources.find(
          (source) =>
            source.originalFormat &&
            source.publicationReference === row.url &&
            source.published === (row.broadcastDate ?? date),
        );
        const original =
          counterpart &&
          db.events.find(
            (event) =>
              event.kind === 'past' &&
              event.sources.includes(counterpart.id) &&
              [event.eventDate, event.date].includes(row.broadcastDate ?? date),
          );
        if (original) {
          original.sources.push(ref.id);
          changes.push({
            title: original.title,
            path: '/campagne/#' + original.id,
          });
          continue;
        }
      }

      const event = {
        id,
        date,
        title: replay ? 'Replay · ' + row.title : 'Report · ' + row.title,
        description: replay
          ? row.broadcastDate
            ? 'Diffusion le ' + dateLabel(row.broadcastDate) + '.'
            : 'Vidéo publiée par ' + host(row.url) + '.'
          : [
              row.previousDate &&
                'Date initiale le ' + dateLabel(row.previousDate) + '.',
              row.newDate
                ? 'Nouvelle date annoncée le ' + dateLabel(row.newDate) + '.'
                : 'Nouvelle date à confirmer.',
            ]
              .filter(Boolean)
              .join(' '),
        kind: 'past',
        category: 'calendrier',
        dateKind: row.published ? 'publication' : 'evenement',
        ...(row.newDate ? { eventDate: row.newDate } : {}),
        candidates: row.candidates,
        sources: [ref.id],
      };
      if (prior && JSON.stringify(prior) === JSON.stringify(event)) continue;
      if (prior) db.events[db.events.indexOf(prior)] = event;
      else db.events.push(event);
      changes.push({ title: event.title, path: '/campagne/#' + id });
    }
  }
}

function recordBrief(db, article, ref, day) {
  if (!article.candidates.length || !['campagne', 'parti'].includes(ref.kind))
    return;
  // An article reports a publication by its issuer. Its headline is never a verified personal pledge.
  const id = 'veille-' + stamp(article.url);
  if (db.events.some((e) => e.id === id || e.sources.includes(ref.id))) return;
  const title = '« ' + article.title + ' »';
  const headline = fold(article.title);
  // A headline from a campaign cannot establish the scope of a judicial proceeding.
  if (
    /\b(plainte|detournement de fonds|enquete (preliminaire|judiciaire)|information judiciaire|mise? en examen|temoin assiste|condamnation|poursuites penales)\b/.test(
      headline,
    )
  )
    return;
  // Relative invitations can already have expired when a feed is indexed.
  if (/\b(rendez vous|venez|rejoignez nous|inscrivez vous)\b/.test(headline)) {
    if (!article.event || article.event.status === 'EventCancelled') return;
    const start = article.event.start;
    const eventDay =
      start.length === 10 ? start : civilDateInParis(new Date(start));
    if (eventDay < day) return;
  }
  const category =
    article.event || /\b(meeting|reunion publique|deplacement)\b/.test(headline)
      ? 'meeting'
      : /\b(programme|proposition\w*)\b/.test(headline)
        ? 'programme'
        : /\b(candidature|investiture|retrait)\b/.test(headline)
          ? 'candidature'
          : null;
  if (!category) return;
  db.events.push({
    id,
    date: article.date,
    title,
    description: 'Publication de ' + host(article.url) + '.',
    kind: 'past',
    category,
    dateKind: 'publication',
    candidates: article.candidates,
    sources: [ref.id],
    briefProposedOn: day,
  });
  return true;
}

export function pendingBriefs(events, sources) {
  const sourcesById = new Map(sources.map((source) => [source.id, source]));
  return events.flatMap((event) => {
    if (!event.briefProposedOn || event.publicationBrief) return [];
    const source = event.sources
      .map((id) => sourcesById.get(id))
      .find(
        (source) =>
          source &&
          ['campagne', 'parti'].includes(source.kind) &&
          event.id === 'veille-' + stamp(source.url),
      );
    if (!source) return [];
    return [{ id: event.id, title: event.title, source: source.url }];
  });
}

function recordMeeting(db, article, ref, day) {
  const info = article.event;
  if (
    !info ||
    article.candidates.length !== 1 ||
    !['parti', 'campagne'].includes(ref.kind)
  )
    return;
  const id = 'rdv-' + stamp(article.url),
    candidate = article.candidates[0];
  if (
    fold(info.performer) !==
    fold(db.candidates.find((c) => c.id === candidate).name)
  )
    return;
  const dated = info.start.length !== 10,
    instant = dated ? new Date(info.start) : null;
  const date = dated ? civilDateInParis(instant) : info.start;
  const when = dated
    ? new Intl.DateTimeFormat('fr-FR', {
        timeZone: 'Europe/Paris',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(instant)
    : null;
  const city =
    db.agenda.cities.find((c) => fold(c.name) === fold(info.city))?.id ?? null;
  const status = info.status === 'EventCancelled' ? 'annule' : 'annonce';
  const prior = db.agenda.events.find(
    (e) =>
      e.id === id ||
      (e.candidate === candidate &&
        (e.source === ref.id || e.additionalSources?.includes(ref.id))),
  );
  if (prior && (prior.id !== id || prior.status === 'tenu')) return;
  if (
    !prior &&
    (date < day ||
      db.agenda.events.some(
        (e) =>
          e.candidate === candidate &&
          e.date === date &&
          (e.city === city || e.source === ref.id),
      ))
  )
    return;
  const row = {
    id,
    candidate,
    date,
    time: when,
    timezone: 'Europe/Paris',
    city,
    title: article.title,
    venue: [info.venue, info.city].filter(Boolean).join(', ') || null,
    note: 'Annonce publiée sur ' + host(article.url) + '.',
    source: ref.id,
    status,
  };
  if (prior && JSON.stringify(prior) === JSON.stringify(row)) return;
  if (prior) Object.assign(prior, row);
  else db.agenda.events.push(row);
  db.agenda.checked = day;
  return { title: article.title, path: '/agenda/#' + id };
}

function recordProposal(db, parent, source, item, day, at) {
  const id = 'mesure-' + stamp(source.id + '#' + item.number);
  const prior = db.measures.find((m) => m.id === id);
  const n = String(item.number);
  if (prior) {
    if (prior.title === item.title) return;
    return {
      pending: {
        id,
        version: prior.revision,
        sourceId: source.id,
        url: source.url,
        locator: 'Proposition n° ' + n,
        before: prior.title,
        observed: item.title,
        checkedAt: at,
      },
    };
  }
  if (
    db.measures.some(
      (m) =>
        m.parentId === parent.id &&
        (fold(m.title) === fold(item.title) ||
          m.sourceRefs.some(
            (r) =>
              r.sourceId === source.id &&
              new RegExp('\\bproposition (n )?' + n + '\\b').test(
                fold(r.locator),
              ),
          )),
    )
  )
    return;
  const snap = {
    title: item.title,
    description:
      'Intitulé de la proposition n° ' + n + ' dans le document cité.',
    beneficiaries: null,
    timing: null,
    financing: null,
    metrics: [],
    amounts: [],
    sourceRefs: [{ sourceId: source.id, locator: 'Proposition n° ' + n + '.' }],
    scope: parent.scope,
    ...(parent.partyAuthor ? { partyAuthor: parent.partyAuthor } : {}),
    edition: parent.edition,
    checked: day,
  };
  db.measures.push({
    id,
    parentId: parent.id,
    candidate: parent.candidate,
    theme: parent.theme,
    revision: 1,
    ...snap,
  });
  db.versions.push({
    id: id + '-v1',
    measureId: id,
    number: 1,
    kind: 'import',
    observedOn: day,
    recordedAt: at,
    summary: 'Lecture de l’intitulé numéroté sur la page du programme.',
    snapshot: snap,
  });
  return { published: { title: item.title, path: '/mesures/' + id + '/' } };
}

export function integrate(
  raw,
  db,
  run,
  attempt,
  now = Date.now(),
  config = catalog,
) {
  const report = input.parse(raw);
  if (
    !/^[1-9]\d{0,15}$/.test(run) ||
    !Number.isSafeInteger(attempt) ||
    attempt < 1
  )
    throw Error('Exécution inconnue');
  const at = Date.parse(report.checkedAt),
    day = civilDateInParis(new Date(at));
  if (
    at > now ||
    now - at > 24 * 3600e3 ||
    report.since > day ||
    Date.parse(day) - Date.parse(report.since) > 31 * 864e5
  )
    throw Error('Relevé périmé');
  const people = db.candidates.filter((c) => !c.withdrawnOn);
  const queries = new Map(report.queries.map((q) => [q.id, q.count]));
  const priority = report.scope === 'annonces';
  if (priority && report.media) throw Error('Médias hors du passage complet');
  const desks = priority
    ? Object.keys(config.announcements)
    : Object.keys(editorialSections);
  const owners = new Map();
  for (const c of people)
    for (const id of config.candidates[c.id] ?? [c.statusSource]) {
      const list = owners.get(id) ?? [];
      list.push(c.id);
      owners.set(id, list);
    }
  const origins = new Set(
    priority
      ? Object.values(config.announcements).flat()
      : [
          ...owners.keys(),
          ...Object.values(config.sections).flatMap((d) => d.sources),
          ...Object.keys(config.programmes),
        ],
  );
  if (
    !sameKeys(
      report.queries.map((q) => q.id),
      new Set(priority ? [] : [...people.map((c) => c.id), ...desks]),
    ) ||
    !sameKeys(
      report.checks.map((c) => c.source),
      origins,
    )
  )
    throw Error('Inventaire incomplet ou différent du dépôt');
  for (const q of report.queries)
    if (
      (q.count === null) !== (q.engine === null) ||
      q.leads.length > (q.count ?? 0) ||
      q.leads.some(
        (l) =>
          l.date < report.since ||
          l.date > day ||
          (q.engine === 'google') !== (l.article !== null),
      )
    )
      throw Error('Résultats de recherche incohérents');
  const previous = db.reviews.find(
    (r) =>
      civilDateInParis(new Date(r.checkedAt)) === day &&
      (r.scope === 'annonces') === priority,
  );
  if (
    (previous?.hosted && Date.parse(previous.checkedAt) > at) ||
    db.reviews.some(
      (review) =>
        review.hosted?.run === run && review.hosted.attempt >= attempt,
    )
  )
    return;
  const changes = Object.fromEntries(desks.map((k) => [k, []])),
    refs = new Set(),
    checks = new Map();
  const programmeReview = [];
  let newPendingBriefs = 0;
  for (const row of report.checks) {
    const source = db.sources.find((s) => s.id === row.source);
    if (
      !source ||
      (priority &&
        (row.proposals.length ||
          !['campagne', 'parti', 'institution'].includes(source.kind))) ||
      (!row.ok && (row.publications.length || row.proposals.length))
    )
      throw Error('Origine incohérente');
    if (
      row.url === null
        ? row.ok
        : ![source.url, new URL('/', source.url).href].includes(row.url)
    )
      throw Error('Point de départ non autorisé');
    checks.set(source.id, row.ok);
    if (row.proposals.length && !Object.hasOwn(config.programmes, source.id))
      throw Error('Document de programme non répertorié');
    if (
      new Set(row.proposals.map((p) => p.number)).size !== row.proposals.length
    )
      throw Error('Numéro de proposition ambigu');
    for (const item of row.proposals) {
      const parent = db.engagements.find(
        (e) =>
          e.id === config.programmes[source.id] &&
          e.sources.includes(source.id),
      );
      if (
        !parent ||
        !['campagne', 'parti'].includes(parent.scope) ||
        !['campagne', 'parti'].includes(source.kind)
      )
        throw Error('Attribution de programme inconnue');
      const change = recordProposal(
        db,
        parent,
        source,
        item,
        day,
        report.checkedAt,
      );
      if (change?.published) changes.propositions.push(change.published);
      if (change?.pending) programmeReview.push(change.pending);
    }
    for (const a of row.publications) {
      const knownMeeting =
        a.event &&
        a.candidates.length === 1 &&
        db.agenda.events.some(
          (e) =>
            e.id === 'rdv-' + stamp(a.url) &&
            e.candidate === a.candidates[0] &&
            e.date >= day &&
            e.status !== 'tenu',
        );
      if (
        !permittedArticle(a.url, source) ||
        (a.date < report.since && !knownMeeting) ||
        a.date > day ||
        new Set(a.candidates).size !== a.candidates.length ||
        a.candidates.some((id) => !owners.get(source.id)?.includes(id))
      )
        throw Error('Publication non rattachée à son origine');
      // Only first-party pages enter the source catalogue automatically.
      if (!['institution', 'campagne', 'parti'].includes(source.kind)) continue;
      const ref = recordSource(db, source, a, day);
      if (a.date >= report.since) {
        refs.add(ref.id);
        if (recordBrief(db, a, ref, day)) newPendingBriefs++;
      }
      const meeting = recordMeeting(db, a, ref, day);
      if (meeting) changes.agenda.push(meeting);
    }
  }
  if (report.media)
    publishCampaignMedia(
      db,
      report,
      config,
      checks,
      people,
      day,
      refs,
      changes.breves,
    );
  const machine = db.daily[0];
  const checksForDesk = (id) =>
    priority
      ? config.announcements[id]
      : [
          ...new Set([
            ...config.sections[id].sources,
            ...(id === 'propositions' ? Object.keys(config.programmes) : []),
          ]),
        ];
  const partial = new Set(
    report.checks.filter((c) => c.issues?.length).map((c) => c.source),
  );
  const pendingNote =
    newPendingBriefs === 1
      ? 'Une brève attend son illustration.'
      : `${newPendingBriefs} brèves attendent leur illustration.`;
  const proposalNote =
    programmeReview.length === 1
      ? 'Un intitulé de proposition a changé et demande une relecture.'
      : `${programmeReview.length} intitulés de propositions ont changé et demandent une relecture.`;
  const sections = desks.map((id) => {
    const sources = checksForDesk(id),
      accessible = sources.filter((s) => checks.get(s)).length,
      count = queries.get(id);
    const status =
      !accessible && (priority || count === null)
        ? 'indisponible'
        : !accessible ||
            count === null ||
            accessible < sources.length ||
            sources.some((s) => partial.has(s))
          ? 'partiel'
          : 'consulte';
    const note = priority
      ? accessible +
        ' sur ' +
        sources.length +
        ' sources officielles accessibles.'
      : (count === null
          ? 'Recherche d’actualité indisponible.'
          : count +
            ' résultat' +
            (count > 1 ? 's' : '') +
            ' dans l’index d’actualité.') +
        ' ' +
        accessible +
        ' sur ' +
        sources.length +
        ' références de la rubrique accessibles.';
    const links = byPath(changes[id]);
    return {
      id,
      status: status === 'indisponible' && links.length ? 'partiel' : status,
      note:
        id === 'breves' && newPendingBriefs
          ? `${note} ${pendingNote}`
          : id === 'propositions' && programmeReview.length
            ? `${note} ${proposalNote}`
            : note,
      sources,
      changes: links,
    };
  });
  const candidateIds = people
    .filter((c) => queries.has(c.id) && queries.get(c.id) !== null)
    .map((c) => c.id);
  const manual = previous && !previous.hosted;
  const hosted = {
    run,
    attempt,
    since: report.since,
    queries: report.queries,
    checks: report.checks.map((c) => ({
      id: c.source,
      ok: c.ok,
      url: c.url,
      ...(c.issues?.length ? { issues: c.issues } : {}),
    })),
    publications: [...refs],
    changes: byPath(Object.values(changes).flat()),
  };
  const next = {
    ...(priority ? { scope: 'annonces' } : {}),
    checkedAt: report.checkedAt,
    ...(machine
      ? { collection: { run: machine.run, attempt: machine.attempt } }
      : {}),
    candidates: manual ? previous.candidates : candidateIds,
    sections: manual ? previous.sections : sections,
    hosted,
  };
  if (manual) {
    next.manualCheckedAt = previous.manualCheckedAt ?? previous.checkedAt;
    db.reviews.splice(db.reviews.indexOf(previous), 1);
  }
  db.reviews.unshift(next);
  db.reviews.sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
  editorialReviewSchema(db.candidates, db.sources).parse(db.reviews);
  return programmeReview;
}

const files = {
  candidates: 'candidates',
  sources: 'sources',
  engagements: 'engagements',
  themes: 'themes',
  events: 'events',
  polls: 'polls',
  budget: 'budget',
  meta: 'meta',
  measures: 'measures',
  versions: 'versions',
  watch: 'watch',
  reviews: 'editorial-reviews',
  daily: 'daily-updates',
  agenda: 'campaign-agenda',
  budgets: 'programme-budgets',
};
const writable = [
  'sources',
  'events',
  'measures',
  'versions',
  'reviews',
  'agenda',
];
async function saveBriefDrafts(raw, db, target) {
  const today = civilDateInParis(new Date(raw.checkedAt));
  const review = db.reviews.find(
    (entry) => entry.hosted && entry.checkedAt === raw.checkedAt,
  );
  const coverage =
    review?.sections.find(({ id }) => id === 'breves')?.status ??
    'indisponible';
  const legislation = legislativeVotesSchema.parse(
    JSON.parse(await readFile(new URL('legislative-votes.json', data), 'utf8')),
  );
  if (validateLegislativeReferences(legislation, db).length)
    throw Error('Incohérence du registre institutionnel');
  const { parseFrontmatter } =
    await import('@astrojs/internal-helpers/frontmatter');
  const folder = new URL('../src/content/breves/', import.meta.url);
  const existingEvents = new Set();
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const { frontmatter } = parseFrontmatter(
      await readFile(new URL(entry.name, folder), 'utf8'),
    );
    existingEvents.add(idSchema.parse(frontmatter.event));
  }
  const drafts = prepareBriefDrafts({
    queued: pendingBriefs(db.events, db.sources),
    events: db.events,
    sources: db.sources,
    agenda: db.agenda,
    candidates: db.candidates,
    today,
    coverage,
    ballots: legislation.ballots,
    existingEvents,
  });
  const result = new URL('./brouillons.json', target);
  const temporary = new URL('./brouillons-' + randomUUID() + '.tmp', target);
  try {
    await writeFile(temporary, JSON.stringify(drafts, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    });
    await rename(temporary, result);
  } finally {
    await unlink(temporary).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
  console.log(
    `Brouillons préparés ${drafts.drafts.length}. État ${drafts.status}.`,
  );
}

export async function readEditorialArtifact(target) {
  const file = await open(
    target,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > 1024 * 1024)
      throw Error('Artefact invalide');
    const bytes = Buffer.alloc(stat.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await file.read(
        bytes,
        length,
        bytes.length - length,
      );
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length !== stat.size)
      throw Error('Artefact modifié pendant la lecture');
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
        bytes.subarray(0, length),
      ),
    );
  } finally {
    await file.close();
  }
}

async function main() {
  const mode = process.argv[2];
  if (
    process.argv.length > 3 ||
    (mode !== undefined && !['--check', '--draft-briefs'].includes(mode))
  )
    throw Error('Argument inconnu');
  const target = new URL(
    '../artifacts/editorial/edition.json',
    import.meta.url,
  );
  const raw = await readEditorialArtifact(target);
  const db = Object.fromEntries(
    await Promise.all(
      Object.entries(files).map(async ([k, name]) => [
        k,
        JSON.parse(await readFile(new URL(name + '.json', data), 'utf8')),
      ]),
    ),
  );
  const before = Object.fromEntries(
    writable.map((k) => [k, JSON.stringify(db[k])]),
  );
  const programmeReview = integrate(
    raw,
    db,
    process.env.GITHUB_RUN_ID,
    Number(process.env.GITHUB_RUN_ATTEMPT),
  );
  const errors = [
    ...validateDataset(db),
    ...validateFeatures(db),
    ...validateVisualReferences(
      db.budgets,
      agendaSchema.parse(db.agenda),
      db.candidates,
      db.sources,
      db.versions,
    ),
  ];
  if (errors.length) throw Error('Incohérence dans les données éditoriales');
  if (mode === '--check') return;
  if (mode === '--draft-briefs') {
    await saveBriefDrafts(raw, db, target);
    return;
  }
  for (const k of writable)
    if (before[k] !== JSON.stringify(db[k]))
      await writeFile(
        new URL(files[k] + '.json', data),
        JSON.stringify(db[k], null, 2) + '\n',
      );
  await writeFile(
    new URL('./breves-a-illustrer.json', target),
    JSON.stringify(pendingBriefs(db.events, db.sources), null, 2) + '\n',
  );
  if (programmeReview)
    await writeFile(
      new URL('./programmes-a-relire.json', target),
      JSON.stringify(programmeReview, null, 2) + '\n',
      { mode: 0o600 },
    );
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((err) => {
    console.error(
      err instanceof z.ZodError ? 'Structure du relevé invalide.' : err.message,
    );
    process.exitCode = 1;
  });
