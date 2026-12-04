import test from 'node:test';
import assert from 'node:assert/strict';
import { salaryCents, salaryExampleLimit } from '../src/lib/csg-paie.mjs';
import { csgPolicyExample } from '../src/lib/csg-scenarios.mjs';

test('la référence, le gain avant impôt et la part déductible restent distincts', () => {
  const { reference, attal, appel } = csgPolicyExample(salaryCents('2 000,00'));
  assert.deepEqual(
    [reference.total, attal.total, attal.deducted],
    [18078, 18078, 13362],
  );
  assert.deepEqual([appel.total, appel.deducted], [9039, 6681]);
  for (const result of Object.values(csgPolicyExample(salaryCents('0,00'))))
    assert.equal(result.total, 0);
});

test('les tranches et le plafond du modèle conservent les centimes', () => {
  const scenarios = [
    '2 499,99',
    '2 500,00',
    '2 500,01',
    '2 500,04',
    '3 999,99',
    '4 000,00',
    '4 000,01',
  ].map((text) => csgPolicyExample(salaryCents(text)));
  assert.deepEqual(
    scenarios.map(({ appel }) => appel.gross),
    [125000, 125000, 125000, 125001, 162500, 162500, 162500],
  );
  assert.deepEqual(
    scenarios.map(({ appel }) => appel.total),
    [11299, 11299, 11299, 11299, 14689, 14689, 14689],
  );
  assert.equal(csgPolicyExample(salaryExampleLimit).reference.total, 144805);
  assert.throws(() => csgPolicyExample(salaryExampleLimit + 1), RangeError);
  assert.throws(() => csgPolicyExample(-1), RangeError);
});
