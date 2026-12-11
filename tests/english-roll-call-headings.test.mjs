import assert from 'node:assert/strict';
import test from 'node:test';
import { englishRollCallTitle } from '../src/lib/english-roll-call-headings.mjs';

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
