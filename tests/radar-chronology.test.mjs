import assert from 'node:assert/strict';
import test from 'node:test';
import events from '../src/data/events.json' with { type: 'json' };
import sources from '../src/data/sources.json' with { type: 'json' };
import protocols from '../src/data/radar-protocols.json' with { type: 'json' };
import publications from '../src/data/poll-publication-documents.json' with { type: 'json' };
import polls from '../src/data/polls.json' with { type: 'json' };
import {
  chronologyFrame,
  chronologyDateLabel,
} from '../src/lib/radar/graphics.mjs';
import { chronologyDates, temporalRelation } from '../src/lib/radar/time.mjs';

test('Carros conserve les dates des deux publications et du rendez-vous annoncé', () => {
  for (const [id, publicationDate] of [
    ['veille-233537b15f326bfe3e32', '2026-11-23'],
    ['veille-f503e4dfca013db7b3be', '2026-11-27'],
  ]) {
    const event = events.find((row) => row.id === id);
    assert.deepEqual(chronologyDates(event), {
      date: publicationDate,
      dateKind: 'publication',
      publicationDate,
      eventDate: '2026-11-28',
      updatedDate: null,
    });
    assert.equal(
      sources.find((source) => source.id === event.sources[0]).published,
      publicationDate,
    );
  }
});

test('Un repère ne substitue jamais le jour de publication à une date inconnue', () => {
  const date = '2026-12-01';
  const terrain = { start: '2026-11-28', end: date, published: date };
  const publication = chronologyDates({ date, dateKind: 'publication' });
  assert.equal(publication.eventDate, null);
  assert.equal(publication.updatedDate, null);
  assert.equal(
    chronologyDateLabel(publication.dateKind),
    'Publication du document',
  );
  assert.equal(
    temporalRelation(
      { start: publication.date, end: publication.date },
      terrain,
    ),
    'pendant',
  );
  const frame = chronologyFrame(terrain, publication);
  assert.equal(frame.event, frame.finish);
  assert.equal(frame.event, frame.publication);
  assert.equal(
    frame.relation,
    'Dernier jour des entretiens et jour de la publication',
  );
  const update = chronologyDates({ date, dateKind: 'mise-a-jour' });
  assert.equal(update.publicationDate, null);
  assert.equal(update.eventDate, null);
  assert.equal(update.updatedDate, date);
  assert.equal(
    chronologyFrame(terrain, update).relation,
    'Date de mise à jour',
  );
  const event = chronologyDates({ date, dateKind: 'evenement' });
  assert.equal(event.eventDate, date);
  assert.equal(event.publicationDate, null);
});

test('La notice 10405 utilise le même PDF et conserve les pages de citation', () => {
  const url =
    'https://www.commission-des-sondages.fr/files/notices/2026/decembre/10405-pres-iv-ifop-1er-decembre.pdf';
  const source = sources.find((row) => row.id === 'notice-commission-10405');
  const publication = publications['ifop-2026-11-27'];
  const protocol = protocols.find(
    ({ surveyId }) => surveyId === 'ifop-2026-11-27',
  );
  const page10 = polls.find(({ id }) => id === 'ifop-2026-12-01-10405-p10');
  assert.equal(source.url, url);
  assert.equal(publication.noticeSource, source.id);
  assert.equal(
    publication.documents.find(({ kind }) => kind === 'notice').url,
    url,
  );
  assert.equal(protocol.url, `${url}#page=9`);
  assert.equal(page10.noticeSource, source.id);
  assert.equal(page10.noticePage, 10);
  assert.equal(page10.usefulSample, 1096);
});
