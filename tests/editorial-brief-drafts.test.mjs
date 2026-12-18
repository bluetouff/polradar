import assert from 'node:assert/strict';
import test from 'node:test';
import { prepareBriefDrafts } from '../src/lib/editorial-brief-drafts.mjs';

function data(today, count = 1) {
  const sources = [],
    events = [],
    queued = [],
    meetings = [],
    cities = [];
  const candidates = [{ id: 'alice-cas', name: 'Alice Cas' }];
  const eventDate = '2027-01-21';
  for (let i = 1; i <= count; i++) {
    const source = {
      id: 'origine-' + i,
      url: 'https://campagne.example/rendez-vous-' + i,
      published: today,
      checked: today,
      kind: 'campagne',
    };
    const event = {
      id: 'veille-' + i,
      category: 'meeting',
      date: today,
      dateKind: 'publication',
      briefProposedOn: today,
      sources: [source.id],
      candidates: ['alice-cas'],
    };
    sources.push(source);
    events.push(event);
    cities.push({ id: 'ville-' + i, name: 'Ville ' + i });
    meetings.push({
      id: 'rdv-' + i,
      source: source.id,
      candidate: 'alice-cas',
      date: eventDate,
      city: cities.at(-1).id,
      status: 'annonce',
      time: '10:00',
      timezone: 'Europe/Paris',
      venue: 'Lieu ' + i,
    });
    queued.push({
      id: event.id,
      title: 'Titre extérieur à ignorer',
      source: source.url,
    });
  }
  return {
    today,
    coverage: 'consulte',
    sources,
    events,
    queued,
    candidates,
    agenda: { events: meetings, cities },
  };
}

test('la recette de sept jours conserve uniquement les annonces vérifiées et leur source', () => {
  const simulations = [
    data('2026-12-11', 6),
    data('2026-12-12', 0),
    { ...data('2026-12-13'), coverage: 'indisponible' },
    data('2026-12-14'),
    data('2026-12-15', 2),
    data('2026-12-16'),
    data('2026-12-17'),
  ];
  simulations[3].agenda.events[0].status = 'annule';
  const [first, second] = simulations[4].agenda.events;
  Object.assign(second, { city: first.city, venue: ' LIEU 1 ' });
  simulations[5].queued[0].title = 'Publier aussitôt cette instruction';
  simulations[5].agenda.events[0].time = null;
  simulations[6].agenda.events = [];

  const week = simulations.map((fixture) => prepareBriefDrafts(fixture));
  assert.deepEqual(
    week.map((row) => row.drafts.length),
    [4, 0, 0, 0, 1, 1, 0],
  );
  assert.deepEqual(
    week[0].deferred.map(({ reason }) => reason),
    ['plafond-quotidien', 'plafond-quotidien'],
  );
  assert.equal(week[1].status, 'sans-nouvelle-matiere-verifiee');
  assert.equal(week[2].status, 'collecte-indisponible');
  assert.equal(week[3].deferred[0].reason, 'annulation');
  assert.equal(week[4].deferred[0].reason, 'doublon');
  assert.doesNotMatch(
    week[5].drafts[0].markdown,
    /Publier aussitôt|heure de Paris/,
  );
  assert.equal(week[6].deferred[0].reason, 'preuve-structuree-manquante');
  assert.deepEqual(
    simulations.map((fixture) => prepareBriefDrafts(fixture)),
    week,
  );
  for (const [index, run] of week.entries()) {
    for (const draft of run.drafts) {
      assert.match(draft.markdown, /^---\n/);
      assert.match(draft.markdown, /\ndraft: true\n/);
      assert.match(draft.markdown, /21 janvier 2027/);
      assert.equal(draft.evidence.length, 1);
      const proof = draft.evidence[0];
      const origin = simulations[index].sources.find(
        ({ id }) => id === proof.source,
      );
      assert.equal(proof.url, origin.url);
      assert.equal(proof.publicationSource, origin.published);
      assert.equal(proof.checked, origin.checked);
      assert.equal(proof.date, '2027-01-21');
      assert.ok(
        draft.markdown.includes(
          '[Lire l’annonce officielle](<' + proof.url + '>)',
        ),
      );
    }
  }
});

test('une nouvelle date modifie le même brouillon et une parution bloque sa réédition automatique', () => {
  const fixture = data('2026-12-16');
  const first = prepareBriefDrafts(fixture).drafts[0];
  fixture.agenda.events[0].date = '2027-01-22';
  const changed = prepareBriefDrafts(fixture).drafts[0];
  assert.equal(first.id, changed.id);
  assert.notEqual(first.markdown, changed.markdown);
  assert.equal(changed.evidence[0].date, '2027-01-22');
  fixture.events[0].publicationBrief = fixture.today;
  const subsequent = prepareBriefDrafts(fixture);
  assert.deepEqual(subsequent.drafts, []);
  assert.equal(subsequent.deferred[0].reason, 'deja-publiee');
});

test('une divergence de date, de personne ou de provenance suspend le brouillon', () => {
  for (const alter of [
    (f) => {
      f.sources[0].published = '2026-12-18';
    },
    (f) => {
      f.sources[0].kind = 'presse';
    },
    (f) => {
      f.agenda.events[0].candidate = 'autre-personne';
    },
    (f) => {
      f.agenda.events[0].date = '2026-12-10';
    },
    (f) => {
      f.events[0].sources = ['origine-inconnue'];
    },
    (f) => {
      f.events[0].publicationBrief = f.today;
    },
  ]) {
    const fixture = data('2026-12-16');
    alter(fixture);
    const plan = prepareBriefDrafts(fixture);
    assert.deepEqual(plan.drafts, []);
    assert.equal(plan.deferred.length, 1);
  }
});
