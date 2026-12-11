import { englishRetirementLaw } from './retirement-law-english';
import { englishPolicyRecord } from './english';

export const englishRetirementCohortPath = '/en/compare/retirement-cohorts/';

export function englishRetirementCohortUrl(id: string) {
  return englishRetirementCohortPath + (id === '1969-et-apres' ? '' : id + '/');
}

export function retirementBirthLabel(id: string) {
  const cohort = englishRetirementLaw.cohorts.find((item) => item.id === id);
  if (!cohort) throw new Error('Missing retirement birth cohort: ' + id);
  return cohort.label;
}

export function englishRetirementVersionLink(original: string) {
  const match = /^\/mesures\/([a-z0-9-]+)\/#version-(\d+)$/u.exec(original);
  if (!match) return original;
  const version = match[1] + '-v' + match[2];
  return englishPolicyRecord(version)?.href ?? original;
}

const translations: Record<string, string> = {
  'Droit en vigueur': 'Current law',
  'Non précisé': 'Unspecified',
  'Âge de départ': 'Retirement age',
  'Âge légal et objectifs des programmes': 'Statutory age and proposed targets',
  'Durée d’assurance ou de cotisation': 'Insurance or contribution period',
  'En trimestres sur le graphique': 'The chart uses quarters',
  'Taux plein sans durée requise':
    'Full rate regardless of contribution record',
  'Âge d’annulation de la décote':
    'Age at which the early-retirement reduction ceases to apply',
  'Départ à taux plein à 60 ans avec 40 annuités de cotisation.':
    'Full-rate retirement at age 60 with 40 years of contributions.',
  'Relèvement progressif en moins de dix ans. Départs anticipés maintenus pour les carrières longues et certaines situations de santé.':
    'A gradual increase over less than ten years, with early retirement retained for long careers and certain health conditions.',
  'Taux plein à 65 ans quelle que soit la durée de cotisation. Le projet conserve la proratisation du montant selon la durée cotisée.':
    'The full rate would apply at age 65 regardless of contribution history. The pension amount would still be prorated by years of contributions.',
  'Abrogation de la réforme de 2023, puis retour à la cible annoncée.':
    'Repeal the 2023 reform, then restore the stated target.',
  'Progression annoncée sur moins de dix ans.':
    'The campaign proposes phasing in the increase over less than ten years.',
  'Droit actuel pour les départs en 2027. En 2028, 2029 et 2030, écart de pension entre les deux calculs plafonné à 3 %, 6 % et 12 % en hausse comme en baisse. Pleine application prévue à partir de 2031.':
    'Current law would apply to people retiring in 2027. In 2028, 2029 and 2030, the difference between the two pension calculations would be capped at 3%, 6% and 12%, in either direction. The rules would apply in full from 2031.',
  'Départ possible avec décote d’environ 7 % par année d’anticipation avant 65 ans. Environ 14 % à 63 ans selon le programme écrit.':
    'People could retire before 65 with a reduction of about 7% per year, or about 14% at age 63 according to the written programme.',
  'Annulation de la décote quelle que soit la durée cotisée ou validée. La proratisation du montant selon la durée cotisée reste applicable.':
    'The reduction would be waived regardless of credited or contributed time. The pension amount would still be prorated by contribution history.',
  'Déclaration publique': 'Public statement',
  'Réponses écrites': 'Written answers',
  'Programme de campagne': 'Campaign programme',
  'Premières mesures de campagne': 'Initial campaign proposals',
  'Projet de campagne': 'Campaign plan',
  'Entretien de campagne': 'Campaign interview',
  'Engagement annoncé': 'Stated commitment',
  Âge: 'Age',
  Durée: 'Contribution period',
  'Âge général proposé': 'Proposed standard age',
  'Âge pour les métiers pénibles': 'Age for physically demanding occupations',
  'Conditions annoncées': 'Stated conditions',
  'Périmètre et calendrier': 'Scope and timetable',
  Plancher: 'Minimum',
  'Carrières longues': 'Long careers',
  'Âge de départ cible': 'Target retirement age',
  'Durée de cotisation': 'Contribution period',
  'Âge d’ouverture des droits': 'Earliest age of entitlement',
  'Âge du taux plein garanti': 'Guaranteed full-rate age',
  'Rétablir la retraite à 60 ans avec 37,5 annuités':
    'Restore retirement at age 60 with 37.5 years of contributions',
  'Lors de la réunion publique de Tarbes du 24 novembre 2026, Nathalie Arthaud défend un âge de départ à 60 ans et une durée de cotisation de 37,5 annuités. La Dépêche du Midi rapporte ses propos le lendemain.':
    'At a public meeting in Tarbes on 24 November 2026, Nathalie Arthaud called for retirement at age 60 with 37.5 years of contributions. La Dépêche du Midi reported her remarks the following day.',
  'Retenir 64 ans comme âge légal de départ à la retraite':
    'Set the statutory retirement age at 64',
  'Sébastien Bonnal retient 64 ans comme âge légal de départ à la retraite. La durée de cotisation fait l’objet d’une réponse distincte.':
    'Sébastien Bonnal puts the statutory retirement age at 64. He addresses the contribution period in a separate answer.',
  'Fixer la durée de cotisation requise pour le taux plein à 41 ans':
    'Require 41 contribution years for the full rate',
  'Sébastien Bonnal indique 41 annuités en réponse à la question sur la durée de cotisation requise pour une retraite à taux plein.':
    'Sébastien Bonnal gives 41 years in answer to the question about the contribution period for a full-rate pension.',
  'Fixer la durée à 172 trimestres sans âge de départ imposé':
    'Require 172 quarters of contributions with no prescribed retirement age',
  'Ouvrir la pension nominale après 172 trimestres cotisés. En cas de départ avant d’avoir cotisé ces trimestres, appliquer une décote qui dépend de l’âge au départ.':
    'Make the pension payable at its nominal rate after 172 contribution quarters. For people retiring with fewer quarters, apply a reduction based on their age at retirement.',
  'Ouvrir ce départ sans condition d’annuités.':
    'Allow retirement at that age regardless of contribution years.',
  'Départ de 60 à 62 ans selon le début de carrière':
    'Retirement at 60 to 62 depending on when the person started work',
  'Proposer de 40 à 42 annuités de cotisation selon l’âge d’entrée dans le premier emploi. Le départ à 60 ans concerne les entrées précoces sur le marché du travail.':
    'Require 40 to 42 contribution years depending on age at the first job. Retirement at 60 would apply to people who entered the labour market early.',
  'Abrogation de la réforme de 2023 prévue au 1er janvier 2028.':
    'The 2023 reform would be repealed on 1 January 2028.',
  'Fixer un plancher de 160 trimestres et revoir la décote':
    'Set a minimum of 160 quarters and revise the pension reduction',
  'Le projet exige au moins 160 trimestres pour liquider la pension et prévoit une décote de 2,5 % par trimestre manquant plafonnée à 50 %. Le résumé ne précise pas l’articulation de cette règle avec le maintien du taux plein automatique à 67 ans.':
    'The plan would require at least 160 quarters to claim a pension, with a reduction of 2.5% for every missing quarter, capped at 50%. The summary leaves open how this would work with the automatic full rate retained at age 67.',
  'Conserver le dispositif des carrières longues quand il est plus favorable':
    'Retain the long-career scheme where it gives a better outcome',
  'La candidate veut permettre de conserver le dispositif des carrières longues quand il est plus favorable que le calcul proposé à partir de l’âge du premier emploi. Le texte rapproche le début de carrière précoce et l’exercice d’un métier pénible.':
    'The candidate would let people keep the long-career rules where they are more favourable than the proposed calculation based on the age of first employment. The text links an early start to working in a physically demanding job.',
  'Porter l’âge légal de départ à 65 ans avec 43 ans et demi de cotisation':
    'Raise the statutory age to 65 with 43.5 years of contributions',
  'Le 22 novembre, David Lisnard confirme un âge légal de 65 ans. Il rectifie le chiffre de 45 années avancé dans la question et précise qu’il propose 43 ans et demi de cotisation. Cette réforme précéderait une transition progressive vers un système mixte.':
    'On 22 November, David Lisnard confirmed a statutory age of 65. He clarified that he proposed 43.5 contribution years, correcting the figure of 45 years in the question. This reform would precede a gradual transition to a mixed pension system.',
  'Abroger la réforme de 2023, puis rétablir un départ à taux plein à 60 ans avec 40 annuités.':
    'Repeal the 2023 reform, then restore full-rate retirement at 60 with 40 contribution years.',
  'Assurés concernés par les règles générales de retraite. Abrogation de la réforme de 2023, puis retour à la cible annoncée.':
    'People covered by the general pension rules. Repeal the 2023 reform, then restore the stated target.',
  'Porter progressivement l’âge de départ à 65 ans et la durée de cotisation à 45 ans.':
    'Gradually raise the retirement age to 65 and the contribution period to 45 years.',
  'Assurés concernés par le relèvement, avec exceptions annoncées pour santé et carrières longues. Progression annoncée sur moins de dix ans.':
    'People affected by the increase, with proposed exceptions for health conditions and long careers. The increase would take less than ten years.',
  'Salariés du privé et agents publics concernés par la réforme proposée. Droit actuel pour les départs en 2027. En 2028, 2029 et 2030, écart de pension entre les deux calculs plafonné à 3 %, 6 % et 12 % en hausse comme en baisse. Pleine application prévue à partir de 2031.':
    'Private-sector employees and public servants affected by the proposed reform. Current law would apply in 2027. In 2028, 2029 and 2030, the difference between the two pension calculations would be capped at 3%, 6% and 12%, in either direction. The rules would apply in full from 2031.',
  'Relever l’âge légal de la retraite à 64 ans en 2032 puis à 65 ans en 2036':
    'Raise the statutory retirement age to 64 in 2032 and 65 in 2036',
  'Sur franceinfo le 29 novembre, Éric Zemmour annonce 64 ans en 2032, puis 65 ans en 2036, pendant le passage progressif à la capitalisation. Il prévoit ensuite un ajustement à l’espérance de vie. Le 26 novembre, sur TF1 et LCI, il avait évoqué 65 ans dès 2032.':
    'On franceinfo on 29 November, Éric Zemmour proposed age 64 in 2032 and 65 in 2036 as part of a gradual move towards funded pensions. He would then link the age to life expectancy. On TF1 and LCI on 26 November, he had mentioned age 65 as early as 2032.',
  'Mesure 108 · règles de départ et de calcul':
    'Proposal 108 · retirement and pension calculation rules',
};

export function englishRetirementCopy(original: string) {
  if (Object.hasOwn(translations, original)) return translations[original];
  return original
    .replace(
      /^(\d+)(?:,(\d+))? annuités$/u,
      (_, years, fraction) =>
        years + (fraction ? '.' + fraction : '') + ' contribution years',
    )
    .replace(
      /^(\d+) ans(?: et (\d+) mois)?$/u,
      (_, years, months) =>
        years + ' years' + (months ? ' and ' + months + ' months' : ''),
    )
    .replace(/^(\d+) trimestres$/u, '$1 quarters');
}
