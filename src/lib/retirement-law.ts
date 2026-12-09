import comparison from '../data/retirement-comparison.json';
import { formatDate, sourceById } from './data';
import { formatAge, retirementPath } from './retirement-comparison.mjs';

const latest = comparison.cohorts.at(-1)!;
const institution = sourceById('assurance-retraite-age');
const effectiveDate = formatDate(comparison.effectiveFrom).replace(
  /^1 /,
  '1er ',
);

export const retirementLaw = {
  id: 'retraite-regime-general',
  title: 'Âge légal et durée d’assurance du régime général',
  checked: comparison.reviewedOn,
  effectiveFrom: comparison.effectiveFrom,
  automaticAgeMonths: comparison.automaticAgeMonths,
  cohorts: comparison.cohorts,
  sources: comparison.legalSources,
  page: retirementPath,
  rules: [
    {
      title: 'Âge légal de départ selon la génération',
      body:
        `Dans le cas général, l’âge légal dépend de la date de naissance. Pour les pensions prenant effet à partir du ${effectiveDate}, il est de ${formatAge(latest.ageMonths)} pour la génération ${latest.label.toLowerCase()}. ` +
        'Le dossier donne l’âge et la durée d’assurance pour les autres générations ainsi que les exceptions.',
      refs: [
        {
          sourceId: institution.id,
          label: `Tableau de l’âge légal pour les retraites prenant effet à partir du ${effectiveDate}`,
          url: institution.url,
        },
      ],
    },
  ],
};
