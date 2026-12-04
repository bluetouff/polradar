import { collectiveLabel } from './attribution.mjs';
import { maxComparisonCandidates } from './compare-selection';
import { latestSourceCheck, questions } from './questions';

const topics = [
  {
    id: 'revenus',
    label: 'Salaires, travail et impôts',
    icon: 'travail',
    ids: [
      'travail-salaire-minimum',
      'travail-duree-travail',
      'fiscalite-csg-salaires',
      'fiscalite-patrimoine-et-revenus',
    ],
  },
  {
    id: 'budget',
    label: 'Logement et dépenses du quotidien',
    icon: 'logement',
    ids: [
      'logement-regulation-loyers',
      'logement-premier-achat',
      'climat-prix-electricite-menages',
      'climat-prix-carburants-pompe',
      'social-prix-alimentation',
      'climat-tarifs-transports-quotidiens',
    ],
  },
  {
    id: 'famille',
    label: 'Soins et famille',
    icon: 'sante',
    ids: [
      'sante-remboursement-soins',
      'sante-installation-medecins',
      'social-garde-jeunes-enfants',
      'social-allocations-familiales',
    ],
  },
  {
    id: 'retraite',
    label: 'Retraite et héritage',
    icon: 'retraites',
    ids: [
      'retraites-conditions-depart',
      'retraites-protection-revenus',
      'fiscalite-transmission-patrimoine',
    ],
  },
];

const byQuestion = new Map(
  questions.map((question) => [question.id, question]),
);

function buildEverydayQuestion(id: string) {
  const question = byQuestion.get(id);
  if (!question) throw new Error('Question du quotidien introuvable : ' + id);

  const documented = new Map<
    string,
    { id: string; name: string; date: string }
  >();
  for (const { candidate, version, relation, refs } of question.entries) {
    if (
      relation.statut !== 'version-courante' ||
      collectiveLabel(version.snapshot) ||
      version.snapshot.scope === 'archive' ||
      !refs.some(({ source }) => {
        const status = latestSourceCheck(source.id)?.status;
        return status === undefined || status === 'accessible';
      })
    )
      continue;

    const date = version.observedOn;
    const previous = documented.get(candidate.id);
    if (!previous || previous.date < date)
      documented.set(candidate.id, {
        id: candidate.id,
        name: candidate.name,
        date,
      });
  }

  // Une question mise en avant doit pouvoir remplir le comparateur.
  if (documented.size < maxComparisonCandidates) return [];
  const sample = [...documented.values()]
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || a.name.localeCompare(b.name, 'fr'),
    )
    .slice(0, 3);
  const params = new URLSearchParams({
    question: id,
    c: sample.map((candidate) => candidate.id).join(','),
    resultats: '1',
  });
  return [
    {
      id,
      title: question.title,
      href: question.href,
      compareHref: '/comparer/#comparaison?' + params.toString(),
      people: documented.size,
      sampleNames: sample.map((candidate) => candidate.name),
    },
  ];
}

export const everydayQuestionGroups = topics
  .map(({ ids, ...group }) => ({
    ...group,
    questions: ids.flatMap(buildEverydayQuestion),
  }))
  .filter(({ questions }) => questions.length);

export const everydayQuestionsById = new Map(
  everydayQuestionGroups.flatMap(({ questions }) =>
    questions.map((question) => [question.id, question]),
  ),
);
