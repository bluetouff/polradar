import assert from 'node:assert/strict';
import test from 'node:test';
import { englishRollCallTitle } from '../src/lib/english-roll-call-headings.mjs';
import archives from '../src/data/parlement/senat-europe.json' with { type: 'json' };
import votingNotes from '../src/data/english-senate-voting-notes.json' with { type: 'json' };

test('a roll call keeps the amendment, sponsor, article and reading in English', () => {
  const title =
    "l'amendement n° 1489 de M. Saintoul et les amendements identiques suivants de suppression de l'article 24 bis du projet de loi de finances pour 2026 (nouvelle lecture).";
  assert.equal(
    englishRollCallTitle('assemblee', title),
    'Amendment No. 1489 by Saintoul and the following identical amendments to delete Article 24 bis of the 2026 budget bill (further reading).',
  );
  assert.equal(
    englishRollCallTitle(
      'assemblee',
      title.replace('de finances', 'sur une autre mesure'),
    ),
    undefined,
  );
  assert.equal(
    englishRollCallTitle(
      'assemblee',
      title.replace('article 24 bis', 'article 24 bis réécrit'),
    ),
    undefined,
  );
});

test('the Senate title preserves each identical amendment with its own sponsor', () => {
  const title =
    'sur les amendements identiques n° 338, présenté par M. Thomas Dossus et les membres du groupe Écologiste - Solidarité et Territoires, n° 537 rectifié bis, présenté par M. Emmanuel Capus et plusieurs de ses collègues, et n° 575, présenté par M. Michaël Weber et les membres du groupe Socialiste, Écologiste et Républicain, à l’article 18 du projet de loi de simplification de la vie économique';
  const translation = englishRollCallTitle('senat', title);
  assert.match(translation, /No\. 338 by Thomas Dossus/);
  assert.match(translation, /No\. 537 \(second revision\) by Emmanuel Capus/);
  assert.match(translation, /No\. 575 by Michaël Weber/);
  assert.match(
    translation,
    /Article 18 of the bill to simplify business regulation$/,
  );
});

test('European Parliament references and split votes keep their official identifiers', () => {
  const title =
    'A10-0260/2026 - Li Andersson - Amendements de la commission compétente - votes séparés - Am 17/3';
  assert.equal(
    englishRollCallTitle('parlement-europeen', title),
    'A10-0260/2026 · Li Andersson · Amendments from the committee responsible · Separate votes · Amendment 17/3',
  );
  assert.equal(
    englishRollCallTitle('parlement-europeen', title + ' - nouvelle réserve'),
    undefined,
  );
});

test('the three reviewed Senate sessions retain translations of their voting notes', () => {
  const sessions = new Set(['2006-2007', '2022-2023', '2023-2024']);
  for (const ballot of archives.scrutins) {
    if (ballot.institution !== 'senat' || !sessions.has(ballot.periode))
      continue;
    for (const note of ballot.misesAuPoint) {
      assert.ok(votingNotes[note.notice], ballot.id);
    }
  }
});

test('Senate titles identify the amendments and articles in the official roll calls', () => {
  const expected = new Map([
    [
      'senat-2022-27',
      /Subamendment No\. 652 by Patrick Chauvet .* amendment No\. 12 .* Article 19 bis/,
    ],
    [
      'senat-2022-26',
      /Government subamendment No\. 677 .* amendment No\. 12 .* Article 19 bis/,
    ],
    [
      'senat-2006-125',
      /Government subamendment No\. 278 .* Philippe Adnot’s amendment No\. 235 .* Article 6/,
    ],
    [
      'senat-2006-123',
      /Amendment No\. 81 .* amendment No\. 128 .* amendment No\. 205 .* Article 5/,
    ],
  ]);
  for (const [id, title] of expected) {
    const ballot = archives.scrutins.find((row) => row.id === id);
    assert.ok(ballot, id);
    assert.match(englishRollCallTitle(ballot.institution, ballot.objet), title);
  }
});
