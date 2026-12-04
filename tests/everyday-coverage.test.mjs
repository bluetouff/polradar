import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import candidates from '../src/data/candidates.json' with { type: 'json' };
import measures from '../src/data/measures.json' with { type: 'json' };
import sources from '../src/data/sources.json' with { type: 'json' };
import versions from '../src/data/versions.json' with { type: 'json' };
import { collectiveLabel } from '../src/lib/attribution.mjs';
import { everydayCoverage } from '../src/lib/everyday-coverage.mjs';
import { everydayTools } from '../src/lib/everyday-tools.mjs';
import { isPublicSourceUrl } from '../src/lib/source-url.mjs';

const coverage = everydayCoverage({ candidates, measures, versions });
const measureById = new Map(measures.map((measure) => [measure.id, measure]));
const sourceById = new Map(sources.map((source) => [source.id, source]));

test('les quatorze outils comptent des positions distinctes avec un passage vérifiable', () => {
  assert.deepEqual(
    [...coverage.keys()],
    everydayTools.map(({ id }) => id),
  );
  for (const [id, tool] of coverage) {
    const ids = tool.positions.map(({ measure }) => measure);
    assert.ok(ids.length > 0, id);
    assert.equal(new Set(ids).size, ids.length, id);
    assert.equal(tool.documented + tool.unlinked.length, tool.total, id);
    assert.equal(
      tool.calculated,
      tool.positions.filter(({ calculated }) => calculated).length,
      id,
    );
    for (const id of ids) {
      const row = measureById.get(id);
      assert.notEqual(row.scope, 'archive', id);
      assert.ok(row.sourceRefs.length, id);
      for (const ref of row.sourceRefs) {
        assert.ok(
          ref.locator && isPublicSourceUrl(sourceById.get(ref.sourceId)?.url),
          id,
        );
      }
    }
  }
});

test('la couverture laisse distincts calcul, déclaration personnelle et texte collectif', () => {
  const workingTime = coverage.get('temps-de-travail');
  assert.equal(
    workingTime.positions.find(
      ({ measure }) => measure === 'melenchon-travail-2',
    ).calculated ?? false,
    false,
  );
  assert.equal(
    workingTime.positions.find(
      ({ measure }) => measure === 'kazib-travail-temps',
    ).calculated,
    true,
  );
  const csg = coverage.get('csg');
  assert.ok(
    csg.positions.some(
      ({ measure }) => measure === 'lisnard-baisser-csg-revenus-activite-66',
    ),
  );
  assert.ok(csg.collectives > 0);
  assert.ok(
    csg.positions.some(
      ({ measure }) =>
        measure === 'bouamrane-baisser-csg-jusquau-salaire-median',
    ),
  );
  assert.ok(csg.unlinked.every(({ withdrawnOn }) => !withdrawnOn));
  assert.equal(
    csg.total,
    candidates.filter(({ withdrawnOn }) => !withdrawnOn).length,
  );
  assert.equal(coverage.get('consultation-medicale').calculated, 0);
});

test('le comparatif des retraites reprend chaque fiche actuelle sourcée des candidatures suivies', () => {
  const tool = coverage.get('retraite');
  const active = new Set(
    candidates.filter(({ withdrawnOn }) => !withdrawnOn).map(({ id }) => id),
  );
  const eligible = measures.filter(
    (row) =>
      row.theme === 'retraites' &&
      row.scope !== 'archive' &&
      row.sourceRefs.length &&
      active.has(row.candidate),
  );
  const linked = new Map(
    tool.positions.map((position) => [position.measure, position]),
  );
  for (const { id } of eligible) assert.ok(linked.has(id), id);
  const personal = new Set(
    eligible.filter((row) => !collectiveLabel(row)).map((row) => row.candidate),
  );
  for (const id of personal) {
    assert.ok(!tool.unlinked.some((candidate) => candidate.id === id), id);
  }
  assert.equal(tool.calculated, 3);
  assert.ok(linked.has('ps-retraites-age-cotisation'));
  assert.equal(
    linked.get('ps-retraites-age-cotisation').calculated ?? false,
    false,
  );
});

test('une nouvelle réponse éditoriale peut être lue depuis un outil sans prendre part à son calcul', () => {
  const base = coverage.get('loyers');
  const added = measures.find(
    (m) =>
      m.theme === 'logement' &&
      m.scope !== 'archive' &&
      m.sourceRefs.length &&
      candidates.some((c) => c.id === m.candidate && !c.withdrawnOn) &&
      !base.positions.some((p) => p.measure === m.id),
  );
  assert.ok(added);
  const expanded = everydayCoverage(
    { candidates, measures, versions },
    new Map([['loyers', [added.id, added.id]]]),
  ).get('loyers');
  assert.equal(expanded.calculated, base.calculated);
  assert.deepEqual(
    expanded.positions.filter((p) => p.measure === added.id),
    [{ measure: added.id }],
  );
});
