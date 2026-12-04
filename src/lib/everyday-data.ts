import { dataset } from './data';
import { everydayCoverage } from './everyday-coverage.mjs';
import { questions, latestSourceCheck } from './questions';

// Each association uses the editorial question that matches the tool's scope.
// Income tax retains its explicitly selected measures: the broader dossier
// also covers wealth taxation, which this household calculation cannot model.
const toolQuestions: Record<string, string> = {
  'temps-de-travail': 'travail-duree-travail',
  smic: 'travail-salaire-minimum',
  csg: 'fiscalite-csg-salaires',
  carburants: 'climat-prix-carburants-pompe',
  loyers: 'logement-regulation-loyers',
  successions: 'fiscalite-transmission-patrimoine',
  'allocations-familiales': 'social-allocations-familiales',
  'consultation-medicale': 'sante-remboursement-soins',
  'abonnement-transports': 'climat-tarifs-transports-quotidiens',
  creche: 'social-garde-jeunes-enfants',
  'premier-achat-immobilier': 'logement-premier-achat',
  electricite: 'climat-prix-electricite-menages',
  retraite: 'retraites-conditions-depart',
};
const byId = new Map(questions.map((q) => [q.id, q]));
const measuresByTool = new Map(
  Object.entries(toolQuestions).map(([tool, id]) => {
    const subject = byId.get(id);
    if (!subject) throw Error('Question inconnue pour le simulateur ' + tool);
    return [
      tool,
      subject.entries
        .filter(
          ({ relation, refs }) =>
            relation.statut === 'version-courante' &&
            refs.some(
              ({ source }) =>
                (latestSourceCheck(source.id)?.status ?? 'accessible') ===
                'accessible',
            ),
        )
        .map(({ measure }) => measure.id),
    ];
  }),
);
export const everydayCoverageById = everydayCoverage(dataset, measuresByTool);
export type EverydayCoverage = NonNullable<
  ReturnType<typeof everydayCoverageById.get>
>;
