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
  csgScenarioFormula,
  csgScenarioPolicies,
  csgScenarioReference,
  csgScenarioSalaries,
  csgScenarioSources,
} from './csg-scenarios.mjs';
import {
  retirementComparison,
  retirementTargetFields,
  retirementTargetRows,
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
  const versionById = new Map(dataset.versions.map((v) => [v.id, v]));
  const sources = new Map(dataset.sources.map((s) => [s.id, s]));
  return {
    version: 1,
    sourceCommit,
    electricite: {
      date: electricityReferenceDate,
      maxAnnualKwh,
      tariff: electricitySources.csv,
      legalSources: {
        vat: electricitySources.vat,
        excise: electricitySources.excise,
      },
      budget: electricityBudget,
      profiles: electricityProfiles.map((profile) => ({
        ...profile,
        rates: electricityPolicies.map((policy) =>
          electricityRate(profile, policy),
        ),
      })),
      policies: electricityPolicies.map((policy) => {
        const version = versionById.get(
          `${policy.measure}-v${policy.revision}`,
        );
        const reference = version?.snapshot.sourceRefs.find(
          (r) => r.sourceId === policy.source,
        );
        return {
          ...policy,
          ...proof(reference, sources.get(policy.source)),
        };
      }),
    },
    csg: {
      year: Number(csgScenarioReference.date.slice(0, 4)),
      date: csgScenarioReference.date,
      payroll: csgScenarioSources.payroll,
      formula: csgScenarioFormula,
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
      targets: retirementTargetRows(dataset).flatMap(({ scope, links }) =>
        links.map(
          ({
            candidate,
            version,
            versionUrl,
            sourceId,
            sourceDocument,
            sourceUrl,
            sourcePassage,
            label,
          }) => ({
            candidate: candidate.id,
            name: candidate.name,
            scope,
            versionId: version.id,
            title: version.snapshot.title,
            url: versionUrl,
            source: sourceId,
            document: sourceDocument,
            sourceUrl,
            passage: sourcePassage,
            fields: retirementTargetFields(version.snapshot, sourceId, label),
          }),
        ),
      ),
    },
  };
}
