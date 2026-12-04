import assert from 'node:assert/strict';
import test from 'node:test';
import { auditDocumentaryFields } from '../scripts/check-documentary-fields.mjs';

const sources = [
  {
    id: 'programme',
    title: 'Programme de test',
    url: 'https://example.org/programme.pdf',
    published: '2026-11-30',
    checked: '2026-12-01',
  },
  {
    id: 'notice',
    title: 'Notice de test',
    url: 'https://example.org/notice.pdf',
    published: null,
    publishedYear: '2026',
    checked: '2026-12-01',
  },
];

const ref = (label, value, options = {}) => ({
  sourceId: options.sourceId ?? 'programme',
  locator: options.locator ?? 'Mesure 10, p. 12',
  fragment: 'page=12',
  fact: {
    label,
    value,
    subject: options.subject ?? 'Aide proposée',
    basis: options.basis,
  },
});

const fiche = (sourceRefs, fields = {}) => ({
  id: 'aide-proposee',
  revision: 3,
  timing: null,
  amounts: [],
  metrics: [],
  beneficiaries: null,
  financing: null,
  sourceRefs,
  ...fields,
});

test('un même chiffre reste distinct par unité, période et condition', () => {
  const refs = [
    { unit: '€', period: 'mois', condition: 'en zone rurale' },
    { unit: '€', period: 'an', condition: 'en zone rurale' },
    { unit: '%', period: 'an', condition: 'en zone rurale' },
    { unit: '€', period: 'mois', condition: 'en zone urbaine' },
  ].map((details) => {
    const r = ref('Montant', '5');
    return { ...r, fact: { ...r.fact, ...details } };
  });
  const run = (rows) => auditDocumentaryFields([fiche(rows)], sources);
  const first = run(refs);
  assert.deepEqual(run([...refs].reverse()), first);
  assert.deepEqual(run([...refs, refs[0]]).aArbitrer, first.aArbitrer);
  assert.equal(first.propositions.length, 0);
  assert.equal(first.aArbitrer[0].lectures.length, 4);
  assert.ok(
    first.aArbitrer[0].lectures.every(
      (r) => r.unite && r.periode && r.condition,
    ),
  );
});

test('compte séparément les champs renseignés et ceux associés à un passage', () => {
  const r = {
    sourceId: 'programme',
    locator: 'Section A',
    fields: ['beneficiaries'],
  };
  const values = {
    beneficiaries: 'Locataires',
    timing: '2029',
    metrics: [{ sourceId: 'programme' }],
  };
  const report = auditDocumentaryFields(
    [fiche([r], values), fiche([r, { ...r, locator: 'Section B' }], values)],
    sources,
  );
  assert.deepEqual(report.couverture.beneficiaries, {
    renseignes: 2,
    avecRepereSource: 2,
  });
  assert.deepEqual(report.couverture.timing, {
    renseignes: 2,
    avecRepereSource: 0,
  });
  assert.deepEqual(report.couverture.metrics, {
    renseignes: 2,
    avecRepereSource: 1,
  });
});

test('propose les cinq champs structurés en conservant les valeurs, le périmètre et leur preuve', () => {
  const measures = [
    fiche([
      ref('Calendrier annoncé', 'Entre 2027 et 2031'),
      ref('Montant proposé', '1 200,50 € par an', { basis: 'Montant maximal' }),
      ref('Bénéficiaires', 'Parents isolés'),
      ref('Condition de ressources', 'Sous le plafond fixé par décret'),
      ref('Financement prévu', 'Aucun financement public jusqu’en 2030'),
    ]),
  ];
  const before = structuredClone(measures);
  const report = auditDocumentaryFields(measures, sources);
  assert.deepEqual(measures, before);
  assert.equal(report.fichesExaminees, 1);
  assert.equal(report.faitsStructures, 5);
  assert.equal(report.extraitsRelus, 0);
  assert.deepEqual(report.aArbitrer, []);
  assert.deepEqual(
    Object.fromEntries(
      report.propositions.map(({ champ, texte }) => [champ, texte]),
    ),
    {
      calendrier: 'Entre 2027 et 2031',
      montants: '1 200,50 € par an',
      beneficiaires: 'Parents isolés',
      conditions: 'Sous le plafond fixé par décret',
      financement: 'Aucun financement public jusqu’en 2030',
    },
  );
  for (const proposal of report.propositions) {
    assert.equal(proposal.fiche, measures[0].id);
    assert.equal(proposal.revision, 3);
    assert.equal(proposal.statut, 'validation-editoriale-requise');
    assert.equal(proposal.sujet, 'Aide proposée');
    assert.deepEqual(proposal.sources, [
      {
        nature: 'fait-structure',
        sourceId: 'programme',
        document: 'Programme de test',
        url: 'https://example.org/programme.pdf#page=12',
        repere: 'Mesure 10, p. 12',
        publication: '2026-11-30',
        consultation: '2026-12-01',
      },
    ]);
  }
  assert.equal(
    report.propositions.find(({ champ }) => champ === 'montants').contexte,
    'Montant maximal',
  );
});

test('ne déduit aucune valeur du repère, du texte de la fiche ou d’une information non renseignée', () => {
  const measures = [
    fiche(
      [
        ref('Montant', 'Aucun montant n’est précisé'),
        ref('Calendrier', 'Non renseigné'),
        ref('Condition', 'Non documentée'),
        ref('Financement', 'Redevance de 2 €', { sourceId: 'introuvable' }),
        ref('Contexte général', 'À compter de 2028'),
        { sourceId: 'programme', locator: 'Voir le calendrier jusqu’en 2032' },
      ],
      { description: 'Un versement de 100 € en 2030.' },
    ),
  ];
  const report = auditDocumentaryFields(measures, sources);
  assert.equal(report.faitsStructures, 5);
  assert.deepEqual(report.propositions, []);
  assert.deepEqual(report.aArbitrer, []);
});

test('laisse de côté les champs renseignés et retrouve les conditions déjà saisies', () => {
  const measures = [
    fiche(
      [
        ref('Calendrier', '2030'),
        ref('Montant', '9 €'),
        ref('Bénéficiaires', 'Résidents'),
        ref('Financement', 'Taxe dédiée'),
        ref('Condition', 'Sous    le plafond'),
        ref('Condition', 'Après six mois de résidence'),
      ],
      {
        timing: '2029',
        beneficiaries: 'Locataires',
        financing: 'Budget annuel',
        amounts: [{ value: 8, unit: '€' }],
        metrics: [{ condition: 'sous le plafond' }],
      },
    ),
  ];
  const report = auditDocumentaryFields(measures, sources);
  assert.deepEqual(
    report.propositions.map(({ champ, texte }) => [champ, texte]),
    [['conditions', 'Après six mois de résidence']],
  );
});

test('déduplique les preuves compatibles et laisse les lectures distinctes à l’arbitrage', () => {
  const initial = ref('Montant', '5 €', { basis: 'Par mois' });
  const variants = [
    initial,
    initial,
    ref('Montant', '5 €', { basis: 'par mois', sourceId: 'notice' }),
    ref('Montant', '5 €', { basis: 'Par an' }),
    ref('Montant', '5 €', {
      basis: 'Par mois',
      subject: 'Prime exceptionnelle',
    }),
    ref('Montant', '8 €', { basis: 'Par mois' }),
  ];
  const report = auditDocumentaryFields([fiche(variants)], sources);
  assert.deepEqual(report.propositions, []);
  assert.deepEqual(
    report,
    auditDocumentaryFields(
      [fiche([...variants].reverse())],
      [...sources].reverse(),
    ),
  );
  const [dispute] = report.aArbitrer;
  assert.equal(dispute.statut, 'lectures-distinctes');
  assert.equal(dispute.champ, 'montants');
  assert.equal(dispute.lectures.length, 4);
  assert.deepEqual(
    dispute.lectures.map(({ sources: proofs }) => proofs.length),
    [1, 2, 1, 1],
  );
  assert.equal(dispute.lectures[1].sources[0].publication, '2026');
});

test('rattache l’extrait relu à la révision, à une source déjà citée et à son repère exact', () => {
  const measures = [fiche([{ sourceId: 'programme', locator: 'Chapitre II' }])];
  const row = {
    fiche: 'aide-proposee',
    revision: 3,
    champ: 'calendrier',
    reference: {
      sourceId: 'programme',
      locator: 'Chapitre II, p. 57',
      fragment: 'page=57',
    },
    extrait: 'Application à partir du 1er janvier 2029.',
    reluLe: '2026-12-02',
  };
  const run = (override = {}, catalogue = sources) =>
    auditDocumentaryFields(measures, catalogue, {
      version: 1,
      extraits: [{ ...row, ...override }],
    });
  const report = run();
  assert.equal(report.extraitsRelus, 1);
  const [proposal] = report.propositions;
  assert.equal(proposal.texte, row.extrait);
  const [proof] = proposal.sources;
  assert.equal(proof.nature, 'extrait-relu');
  assert.equal(proof.url, 'https://example.org/programme.pdf#page=57');
  assert.equal(proof.repere, 'Chapitre II, p. 57');
  assert.equal(proof.reluLe, row.reluLe);
  assert.throws(() => run({ revision: 2 }), /révision inconnue/);
  assert.throws(
    () => run({ reference: { ...row.reference, sourceId: 'notice' } }),
    /source étrangère/,
  );
  assert.throws(
    () => run({ reference: { ...row.reference, locator: '  ' } }),
    /locator/,
  );
  assert.throws(() => run({ reluLe: '2026-02-31' }), /Date civile invalide/);
  assert.throws(
    () => run({}, [{ ...sources[0], url: 'http://example.org/notice.pdf' }]),
    /Adresse publique invalide/,
  );
});
