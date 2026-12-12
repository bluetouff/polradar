import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const data = (file) =>
  JSON.parse(
    readFileSync(
      new URL('../src/data/' + file + '.json', import.meta.url),
      'utf8',
    ),
  );

test('verified polling questions have an English respondent base with the published counts and thresholds', () => {
  const { bases } = data('english-poll-text');
  for (const { id, question } of data('polls')) {
    if (question?.status !== 'verifiee') continue;
    const base = bases[question.base];
    assert.ok(base && base !== question.base, id);
    const numbers = (text) =>
      text.replace(/(\d)[,\s](?=\d{3}\b)/gu, '$1').match(/\d+/g);
    const original = numbers(question.base);
    // Some notices give the ratings 9 or 10 without repeating the scale.
    if (original?.join(',') === '9,10') original.push('10');
    assert.deepEqual(numbers(base), original, id);
  }
});
