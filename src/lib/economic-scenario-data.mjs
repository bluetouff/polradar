import {
  electricityBudget,
  electricityPolicies,
  electricityProfiles,
  electricityRate,
  electricityReferenceDate,
  electricitySources,
  maxAnnualKwh,
} from './electricity-tax.mjs';
import {
  csgPolicyExample,
  csgScenarioPolicies,
  csgScenarioSalaries,
  csgScenarioSources,
} from './csg-scenarios.mjs';
import {
  retirementComparison,
  retirementUrl,
} from './retirement-comparison.mjs';
import { isPublicSourceUrl } from './source-url.mjs';

function proof(reference, source) {
  if (!reference?.locator || !source || !isPublicSourceUrl(source.url))
    throw new Error('Source de scénario introuvable : ' + reference?.sourceId);
  const url = new URL(source.url);
  if (reference.fragment) url.hash = reference.fragment;
  return {
    document: source.title,
    url: url.href,
    passage: reference.locator,
  };
}

export function economicScenarioData(sourceCommit, retirement, dataset) {
  const { programmes } = retirementComparison(
    retirement,
    retirement.cohorts[0],
    dataset,
  );
  const measureById = new Map(dataset.measures.map((m) => [m.id, m]));
  const versionById = new Map(dataset.versions.map((v) => [v.id, v]));
  const sources = new Map(dataset.sources.map((s) => [s.id, s]));
  return {
    version: 1,
    sourceCommit,
    electricite: {
      date: electricityReferenceDate,
      maxAnnualKwh,
      tariff: electricitySources.csv,
      budget: electricityBudget,
      profiles: electricityProfiles.map((profile) => ({
        ...profile,
        rates: electricityPolicies.map((policy) =>
          electricityRate(profile, policy),
        ),
      })),
      policies: electricityPolicies.map((policy) => {
        const measure = measureById.get(policy.measure);
        const reference = measure?.sourceRefs.find(
          (r) => r.sourceId === policy.source,
        );
        return {
          ...policy,
          ...proof(reference, sources.get(policy.source)),
        };
      }),
    },
    csg: {
      year: 2026,
      payroll: csgScenarioSources.payroll,
      policies: csgScenarioPolicies,
      profiles: csgScenarioSalaries.map(csgPolicyExample),
    },
    retraites: {
      reviewedOn: retirement.reviewedOn,
      effectiveFrom: retirement.effectiveFrom,
      automaticAgeMonths: retirement.automaticAgeMonths,
      legalSources: retirement.legalSources,
      cohorts: retirement.cohorts.map((cohort) => ({
        ...cohort,
        url: retirementUrl(cohort.id),
      })),
      programmes: programmes.map((programme, i) => {
        const version = versionById.get(programme.versionId);
        return {
          candidate: retirement.programmes[i].candidate,
          name: programme.name,
          note: programme.note,
          timing: programme.timing,
          versionId: programme.versionId,
          url: programme.versionLink,
          values: programme.values.map((fact) => {
            if (!fact) return null;
            const reference = version.snapshot.sourceRefs.find(
              (r) => r.sourceId === fact.source.id,
            );
            return {
              text: fact.text,
              condition: fact.condition,
              source: fact.source.id,
              ...proof(reference, fact.source),
            };
          }),
        };
      }),
    },
  };
}
