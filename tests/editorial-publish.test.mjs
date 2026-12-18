import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  integrate,
  pendingBriefs,
  readEditorialArtifact,
} from '../scripts/publish-editorial.mjs';
import { editorialSections } from '../src/lib/editorial-reviews.mjs';
test('le relevé éditorial doit être un fichier ordinaire dans la limite de lecture', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'polradar-editorial-'));
  try {
    const ordinary = join(temp, 'observations.json');
    await writeFile(ordinary, '{"checks":[]}');
    assert.deepEqual(await readEditorialArtifact(ordinary), { checks: [] });
    const shortcut = join(temp, 'alias.json');
    await symlink(ordinary, shortcut);
    await assert.rejects(readEditorialArtifact(shortcut));
    await assert.rejects(readEditorialArtifact(temp), /Artefact invalide/);
    await truncate(ordinary, 1024 * 1024 + 1);
    await assert.rejects(readEditorialArtifact(ordinary), /Artefact invalide/);
    await writeFile(ordinary, Buffer.from([0x22, 0xff, 0x22]));
    await assert.rejects(readEditorialArtifact(ordinary), TypeError);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

const keys = Object.keys(editorialSections);
const day = '2026-11-21',
  at = day + 'T18:00:00.000Z',
  now = Date.parse(at) + 1000;
const config = {
  candidates: { test: ['source'] },
  sections: Object.fromEntries(keys.map((k) => [k, { sources: ['source'] }])),
  programmes: { source: 'theme' },
};
function data() {
  return {
    candidates: [{ id: 'test', name: 'Exemple Nom' }],
    sources: [
      {
        id: 'source',
        url: 'https://campagne.example/programme/',
        kind: 'campagne',
        title: 'Programme',
      },
    ],
    events: [],
    engagements: [
      {
        id: 'theme',
        sources: ['source'],
        scope: 'campagne',
        theme: 'sante',
        candidate: 'test',
        edition: '2027',
      },
    ],
    measures: [],
    versions: [],
    agenda: { checked: day, cities: [], events: [] },
    daily: [],
    reviews: [],
  };
}
function report() {
  return {
    checkedAt: at,
    since: '2026-11-20',
    queries: ['test', ...keys].map((id) => ({
      id,
      count: 0,
      engine: 'google',
      leads: [],
    })),
    checks: [
      {
        source: 'source',
        url: 'https://campagne.example/programme/',
        ok: true,
        proposals: [{ number: 3, title: 'Étendre les horaires des centres' }],
        publications: [
          {
            url: 'https://campagne.example/meeting',
            date: day,
            title: 'Meeting de campagne',
            candidates: ['test'],
            event: {
              start: '2026-12-06T13:30:00Z',
              status: 'EventScheduled',
              city: 'Avion',
              venue: 'Salle Jorion',
              performer: 'Exemple Nom',
            },
          },
        ],
      },
    ],
  };
}
const mediaConfig = {
  ...config,
  reviewOrigins: [
    {
      id: 'media',
      url: 'https://diffuseur.example/videos',
      kind: 'presse',
      pathPrefix: '/videos/',
    },
  ],
};
function mediaReport() {
  const replay = {
    source: 'media',
    url: 'https://diffuseur.example/videos/debat',
    title: 'Débat présidentiel',
    published: day,
    broadcastDate: '2026-11-20',
    candidates: ['test'],
  };
  const meeting = {
    source: 'source',
    url: 'https://campagne.example/report',
    title: 'Grand oral des candidats',
    published: day,
    status: 'reprogramme',
    previousDate: '2026-11-22',
    newDate: '2026-11-28',
    candidates: [],
  };
  return { ...report(), media: { replays: [replay], reports: [meeting] } };
}

test('le passage complet publie les replays et les reports sourcés dans la chronologie', () => {
  const db = data(),
    r = mediaReport();
  const postponedMeeting = r.media.reports[0];
  db.sources.push({ id: 'communique', url: postponedMeeting.url });
  db.events.push({
    id: 'grand-oral-annonce',
    kind: 'announced',
    title: postponedMeeting.title,
    date: postponedMeeting.newDate,
    sources: ['communique'],
  });
  integrate(r, db, '1234', 1, now, mediaConfig);
  const replay = db.events.find(({ id }) => id.startsWith('replay-'));
  const postponed = db.events.find(({ id }) => id.startsWith('report-'));
  assert.equal(replay.date, day);
  assert.match(replay.description, /20 novembre 2026/);
  assert.equal(postponed.date, day);
  assert.equal(postponed.eventDate, '2026-11-28');
  assert.match(postponed.description, /22 novembre 2026.*28 novembre 2026/);
  assert.equal(
    db.events.find(({ id }) => id === 'grand-oral-annonce').date,
    postponed.eventDate,
  );
  const changes = db.reviews[0].hosted.changes;
  assert.ok(
    [replay, postponed].every(
      (event) =>
        changes.some(({ path }) => path === '/campagne/#' + event.id) &&
        event.sources.some((id) =>
          db.sources.some((source) => source.id === id),
        ),
    ),
  );
  integrate(r, db, '1235', 1, now, mediaConfig);
  assert.equal(
    db.events.filter(({ category }) => category === 'calendrier').length,
    2,
  );
});

test('une vidéo déjà recensée reçoit le lien du diffuseur et un report déjà documenté reste unique', () => {
  const db = data(),
    r = mediaReport();
  const replay = r.media.replays[0],
    postponed = r.media.reports[0];
  db.sources.push(
    {
      id: 'video-originale',
      url: 'https://www.youtube.com/watch?v=abcdefghijk',
      kind: 'presse',
      originalFormat: 'debat',
      published: replay.broadcastDate,
      publicationReference: replay.url,
    },
    { id: 'communique', url: postponed.url, kind: 'campagne', published: day },
  );
  const original = {
    id: 'debat',
    date: replay.broadcastDate,
    title: 'Un débat',
    kind: 'past',
    sources: ['video-originale'],
  };
  db.events.push(original, {
    id: 'grand-oral',
    kind: 'past',
    date: postponed.published,
    eventDate: postponed.newDate,
    title: postponed.title + ' reporté',
    sources: ['communique'],
  });
  integrate(r, db, '1234', 1, now, mediaConfig);
  integrate(r, db, '1235', 1, now, mediaConfig);
  assert.equal(
    db.events.filter(({ id }) => /^(replay|report)-/.test(id)).length,
    0,
  );
  assert.equal(original.sources.length, 2);
  assert.equal(
    db.sources.find(({ id }) => id === original.sources[1]).url,
    replay.url,
  );
});

test('la publication directe refuse une origine, un chemin ou des dates non vérifiables', () => {
  for (const change of [
    ({ replays }) => {
      replays[0].source = 'tiers';
    },
    ({ replays }) => {
      replays[0].url = 'https://diffuseur.example/hors-perimetre';
    },
    ({ replays }) => {
      replays[0].url = 'https://autre.example/videos/debat';
    },
    ({ replays }) => {
      replays[0].broadcastDate = '2026-11-22';
    },
    ({ reports }) => {
      reports[0].newDate = null;
    },
  ]) {
    const r = mediaReport();
    change(r.media);
    assert.throws(
      () => integrate(r, data(), '1234', 1, now, mediaConfig),
      /non rattaché/,
    );
  }
});

test('un titre partisan sur une procédure reste à vérifier en rédaction', () => {
  const db = data(),
    r = report();
  const article = r.checks[0].publications[0];
  article.event = null;
  article.title = 'Retrait de candidature demandé après une plainte';
  integrate(r, db, '1234', 1, now, config);
  assert.equal(db.events.length, 0);
  assert.ok(db.sources.some((s) => s.url === article.url));
});

test('la veille conserve une brève à illustrer sans annoncer une page publiée', () => {
  const db = data();
  const r = report();
  integrate(r, db, '1234', 1, now, config);
  const [event] = db.events;
  const pending = {
    id: event.id,
    title: '« Meeting de campagne »',
    source: 'https://campagne.example/meeting',
  };
  assert.equal(event.briefProposedOn, day);
  assert.equal(event.publicationBrief, undefined);
  assert.deepEqual(pendingBriefs(db.events, db.sources), [pending]);
  const [review] = db.reviews;
  const section = review.sections.find(({ id }) => id === 'breves');
  assert.match(section.note, /Une brève attend son illustration\./);
  assert.deepEqual(section.changes, []);
  assert.ok(review.hosted.publications.includes(event.sources[0]));
  assert.ok(
    review.hosted.changes.some(({ path }) => path.startsWith('/agenda/')),
  );
  assert.ok(
    review.hosted.changes.some(({ path }) => path.startsWith('/mesures/')),
  );
  assert.ok(
    review.hosted.changes.every(({ path }) => !path.startsWith('/breves/')),
  );

  integrate(r, db, '1234', 2, now, config);
  assert.equal(db.events.length, 1);
  assert.deepEqual(pendingBriefs(db.events, db.sources), [pending]);
  assert.deepEqual(pendingBriefs(db.events, db.sources.slice(0, 1)), []);
  event.publicationBrief = day;
  assert.deepEqual(pendingBriefs(db.events, db.sources), []);
});

test('la reprise conserve les ajouts, les versions et la revue signée du jour', () => {
  const db = data(),
    r = report();
  db.reviews.push({
    checkedAt: day + 'T15:00:00Z',
    candidates: ['test'],
    sections: [
      {
        id: 'agenda',
        status: 'consulte',
        note: 'Revue existante.',
        sources: ['source'],
        changes: [],
      },
    ],
  });
  integrate(r, db, '1234', 1, now, config);
  assert.equal(db.agenda.events[0].time, '14:30');
  assert.equal(db.events[0].dateKind, 'publication');
  assert.equal(db.versions[0].kind, 'import');
  assert.equal(db.reviews[0].manualCheckedAt, day + 'T15:00:00Z');
  assert.equal(db.reviews[0].sections[0].note, 'Revue existante.');
  const once = structuredClone(db);
  integrate(r, db, '1234', 1, now, config);
  assert.deepEqual(db, once);
  r.checks[0].proposals[0].title = 'Étendre les horaires de nuit';
  r.checks[0].publications[0].event.status = 'EventCancelled';
  const pending = integrate(r, db, '1234', 2, now, config);
  assert.equal(db.measures.length, 1);
  assert.equal(db.versions.length, 1);
  assert.deepEqual(db.measures, once.measures);
  assert.deepEqual(db.versions[0], once.versions[0]);
  assert.deepEqual(pending, [
    {
      id: once.measures[0].id,
      version: 1,
      sourceId: 'source',
      url: db.sources[0].url,
      locator: 'Proposition n° ' + r.checks[0].proposals[0].number,
      before: once.measures[0].title,
      observed: 'Étendre les horaires de nuit',
      checkedAt: r.checkedAt,
    },
  ]);
  assert.match(
    db.reviews[0].sections.find(({ id }) => id === 'propositions').note,
    /demande une relecture/,
  );
  assert.equal(db.agenda.events[0].status, 'annule');
  assert.equal(db.events.length, 1);
  assert.equal(db.reviews.length, 2);
  assert.equal(db.reviews[0].hosted.attempt, 2);
  assert.deepEqual(db.reviews[1], once.reviews[0]);
  assert.equal(
    db.reviews[0].hosted.changes.some((item) =>
      item.path.startsWith('/agenda/'),
    ),
    true,
  );
});
test('une panne reste visible et ne publie aucun fait de campagne', () => {
  const db = data(),
    r = report();
  r.queries.forEach((q) => Object.assign(q, { count: null, engine: null }));
  Object.assign(r.checks[0], { ok: false, proposals: [], publications: [] });
  integrate(r, db, '1234', 1, now, config);
  assert.equal(db.reviews[0].candidates.length, 0);
  assert.ok(db.reviews[0].sections.every((s) => s.status === 'indisponible'));
  assert.equal(db.events.length, 0);
});
test('une invitation relative sans date de réunion reste dans le journal des sources', () => {
  const db = data(),
    r = report();
  Object.assign(r.checks[0].publications[0], {
    title: 'Ce samedi, rendez-vous au meeting',
    event: null,
  });
  integrate(r, db, '1234', 1, now, config);
  assert.equal(db.reviews[0].hosted.publications.length, 1);
  assert.equal(db.events.length, 0);
  assert.equal(db.agenda.events.length, 0);
});
test('une annulation explicite reste suivie après la fenêtre de recherche initiale', () => {
  const db = data(),
    r = report();
  integrate(r, db, '1234', 1, now, config);
  const later = structuredClone(r);
  later.checkedAt = '2026-11-22T09:00:00.000Z';
  later.since = '2026-11-22';
  later.checks[0].publications[0].event.status = 'EventCancelled';
  integrate(later, db, '1240', 1, Date.parse(later.checkedAt) + 1000, config);
  assert.equal(db.agenda.events[0].status, 'annule');
  assert.equal(db.events.length, 1);
  assert.equal(db.reviews[0].hosted.changes.length, 1);
  assert.throws(() =>
    integrate(
      later,
      data(),
      '1240',
      1,
      Date.parse(later.checkedAt) + 1000,
      config,
    ),
  );
});
test('les documents étrangers, les attributions incohérentes et les retours périmés sont rejetés', () => {
  for (const edit of [
    (r) =>
      (r.checks[0].publications[0].url = 'https://ailleurs.example/meeting'),
    (r) => (r.checks[0].publications[0].candidates = ['autre']),
    (r) => (r.checks[0].publications[0].date = '2026-11-25'),
    (r) => (r.checks[0].url = 'https://campagne.example/autre'),
    (r) => r.queries.pop(),
    (r) => (r.checkedAt = '2026-11-15T18:00:00Z'),
    (r) => (r.checks[0].publications[0].title = '<em>Titre</em>'),
  ]) {
    const r = report();
    edit(r);
    assert.throws(() => integrate(r, data(), '1234', 1, now, config));
  }
  const r = report();
  r.checks[0].publications[0].event.performer = 'Une autre personne';
  const db = data();
  integrate(r, db, '1234', 1, now, config);
  assert.equal(db.agenda.events.length, 0);
});

test('le contrôle des annonces et le bilan complet du même jour coexistent sans doublon', () => {
  const db = data();
  const priority = report();
  const settings = {
    ...config,
    announcements: {
      candidatures: ['source'],
      agenda: ['source'],
      breves: ['source'],
    },
  };
  priority.checkedAt = day + 'T07:08:00.000Z';
  priority.scope = 'annonces';
  priority.queries = [];
  priority.checks[0].proposals = [];
  const morning = Date.parse(priority.checkedAt) + 1000;
  integrate(priority, db, '1220', 1, morning, settings);
  assert.deepEqual(db.reviews[0].candidates, []);
  assert.deepEqual(db.reviews[0].sections.map((s) => s.id).sort(), [
    'agenda',
    'breves',
    'candidatures',
  ]);
  assert.equal(db.reviews[0].scope, 'annonces');
  integrate(report(), db, '1234', 1, now, settings);
  const frozen = structuredClone(db);
  integrate(priority, db, '1220', 1, morning, settings);
  assert.deepEqual(db, frozen);
  assert.equal(db.reviews.length, 2);
  assert.equal(db.agenda.events.length, 1);
  assert.equal(db.events.length, 1);
  for (const alter of [
    (r) => r.queries.push(report().queries[0]),
    (r) => r.checks[0].proposals.push(report().checks[0].proposals[0]),
    (r) => (r.checks[0].source = 'hors-inventaire'),
  ]) {
    const r = structuredClone(priority);
    alter(r);
    assert.throws(() => integrate(r, data(), '1220', 1, morning, settings));
  }
  const unverified = data();
  unverified.sources[0].kind = 'presse';
  assert.throws(() =>
    integrate(priority, unverified, '1220', 1, morning, settings),
  );
});
