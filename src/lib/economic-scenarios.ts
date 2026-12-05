import retirement from '../data/retirement-comparison.json';
import {
  budget,
  candidateById,
  dataset,
  measureById,
  sourceById,
} from './data';
import { salaryExampleLimit } from './csg-paie.mjs';
import { csgPolicySources, csgScenarioReference } from './csg-scenarios.mjs';
import { debtHorizon } from './debt-scenario.mjs';
import {
  electricityPolicies,
  electricityPeakOffPeakProfiles,
  electricityProfiles,
  electricityReferenceDate,
  electricitySources,
  maxAnnualKwh,
} from './electricity-tax.mjs';
import { incomeTaxLimit, incomeTaxReference } from './income-tax-scenario.mjs';
import { nationalBudgetModel } from './national-budget.mjs';

type VersionBinding = {
  measure: string;
  revision: number;
  reviewedRevision?: number;
  source: string;
  author?: string;
  fragment?: string;
  treatment?: string;
  status?: string;
};

export function scenarioDocument(binding: VersionBinding) {
  const { measure, revision, source, fragment } = binding;
  const entry = measureById(measure);
  const version = dataset.versions.find(
    (candidate) =>
      candidate.measureId === measure && candidate.number === revision,
  );
  const document = sourceById(source);
  if (
    !entry ||
    !version ||
    !document ||
    !version.snapshot.sourceRefs.some((ref) => ref.sourceId === source) ||
    entry.revision !== (binding.reviewedRevision ?? revision)
  ) {
    throw new Error(
      `Réviser le scénario économique lié à ${measure}, version ${revision}, source ${source}.`,
    );
  }
  return {
    measure,
    title: entry.title,
    author: binding.author ?? candidateById(entry.candidate).name,
    theme: entry.theme,
    revision,
    versionId: version.id,
    recordedAt: version.recordedAt,
    href: `/mesures/${measure}/#version-${revision}`,
    scope: version.snapshot.scope,
    treatment: binding.treatment ?? 'simule',
    status: binding.status ?? null,
    source: {
      id: source,
      title: document.title,
      published: document.published,
      checked: document.checked,
      url: document.url,
      href: fragment ? `${document.url}#${fragment}` : document.url,
    },
  };
}

const publicAccounts = {
  date: budget.published,
  label: `Comptes nationaux ${budget.year} · Insee`,
  sources: [sourceById(budget.sourceId).url],
};

const retirementDocuments = retirement.programmes.flatMap(
  ({ versionId, metrics }) => {
    const version = dataset.versions.find(
      (candidate) => candidate.id === versionId,
    );
    if (!version)
      throw new Error(
        `Version de retraite absente du registre des scénarios : ${versionId}.`,
      );
    const sources = new Set(
      metrics.flatMap((key) =>
        version.snapshot.metrics
          .filter((metric) => metric.key === key)
          .map((metric) => metric.sourceId),
      ),
    );
    return [...sources].map((source) =>
      scenarioDocument({
        measure: version.measureId,
        revision: version.number,
        source,
        treatment: 'comparaison-documentaire',
      }),
    );
  },
);

export const economicScenariosPath = '/economie/scenarios/';
export const economicScenariosDataPath = '/api/scenarios-economiques.json';

export const economicScenarios = [
  {
    id: 'dette',
    label: 'Dette publique',
    href: '/economie/scenarios/dette/',
    summary:
      'Comparez dix ans de dette selon la croissance, les taux et le solde primaire.',
    theme: 'fiscalite',
    reference: publicAccounts,
    documents: [],
    parameters: [
      'Croissance nominale',
      'Taux d’intérêt moyen',
      'Solde primaire en points de PIB',
    ],
    limits: [
      `Trajectoire illustrative à ${debtHorizon} ans`,
      'Hypothèses constantes, sans projection macroéconomique ni programme associé.',
    ],
  },
  {
    id: 'impot-revenu',
    label: 'Impôt sur le revenu',
    href: '/economie/scenarios/impot-revenu/',
    summary:
      'Mesurez l’effet d’un gel ou d’une indexation du barème sur un même revenu imposable.',
    theme: 'fiscalite',
    reference: incomeTaxReference,
    documents: [],
    parameters: [
      `Revenu net imposable annuel de 0 à ${incomeTaxLimit.toLocaleString('fr-FR')} euros`,
      'Barème voté, gel, indexation de 2 %',
    ],
    limits: [
      'Personne seule avec une part fiscale.',
      'Hors crédits et réductions d’impôt, prestations et prélèvements sociaux.',
    ],
  },
  {
    id: 'solde-public',
    label: 'Recettes et dépenses publiques',
    href: '/economie/simulateur-budgetaire/',
    summary:
      'Comparez l’effet de deux variations de recettes et de dépenses sur le solde public.',
    theme: 'fiscalite',
    reference: publicAccounts,
    documents: [],
    parameters: [
      `Deux variations de recettes et de dépenses dans la limite de ±${nationalBudgetModel.maxChange} points de PIB.`,
    ],
    limits: [
      nationalBudgetModel.assumption,
      'Effet comptable sans chiffrage d’une proposition particulière.',
    ],
  },
  {
    id: 'electricite',
    label: 'Électricité',
    href: '/economie/simulateurs/electricite/',
    summary: 'Testez trois mesures fiscales sur votre consommation.',
    theme: 'climat',
    reference: {
      date: electricityReferenceDate,
      label: 'Tarif Bleu · France métropolitaine continentale',
      sources: [
        electricitySources.tariffs,
        electricitySources.vat,
        electricitySources.excise,
      ],
    },
    documents: electricityPolicies.map(scenarioDocument),
    parameters: [
      `Contrat Base ${electricityProfiles
        .map(({ kva }) => kva)
        .sort((a, b) => a - b)
        .join(', ')} kVA`,
      `Contrat Heures pleines/Heures creuses ${electricityPeakOffPeakProfiles.map(({ kva }) => kva).join(', ')} kVA, avec la part annuelle en heures creuses`,
      `Consommation annuelle de 0 à ${maxAnnualKwh.toLocaleString('fr-FR')} kWh`,
      'Transfert de la baisse de taxe de 0 à 100 %',
      'Abonnement annuel de référence facultatif, inchangé avant et après',
    ],
    limits: electricityPolicies.map(({ scopeNote }) => scopeNote),
  },
  {
    id: 'csg',
    label: 'CSG sur les salaires',
    href: '/economie/scenarios/csg/',
    summary:
      'Comparez le gain avant impôt et la variation du revenu imposable.',
    theme: 'fiscalite',
    reference: {
      date: csgScenarioReference.date,
      label: 'CSG 2026 sur les salaires du secteur privé',
      sources: [csgScenarioReference.url],
    },
    documents: Object.values(csgPolicySources).map(scenarioDocument),
    parameters: [
      `Salaire brut mensuel de 0 à ${(salaryExampleLimit / 100).toLocaleString('fr-FR')} euros, au centime.`,
    ],
    limits: [
      'Douze paies identiques, hors primes, compléments, CRDS et autres cotisations.',
      'Le revenu imposable est distinct du gain avant impôt. Hors impôt et prestations.',
      'L’annonce de Raphaël Glucksmann porte sur un salaire net. Le barème détaillé manque pour la simuler au même brut.',
    ],
  },
  {
    id: 'retraites',
    label: 'Retraites',
    href: '/comparer/retraites/',
    summary: 'Comparez les âges et les trimestres par génération.',
    theme: 'retraites',
    reference: {
      date: retirement.effectiveFrom,
      label: 'Droit applicable aux départs du régime général',
      sources: retirement.legalSources.map(({ url }) => url),
    },
    documents: retirementDocuments,
    parameters: [
      'Année de naissance',
      'Âge de départ',
      'Durée d’assurance',
      'Âge du taux plein automatique',
    ],
    limits: [
      'Comparaison documentaire par génération. Hors calcul de pension et des droits individuels.',
    ],
  },
] as const;

export const scenariosForMeasure = (measure: string) =>
  economicScenarios.filter(({ documents }) =>
    documents.some((item) => item.measure === measure),
  );
