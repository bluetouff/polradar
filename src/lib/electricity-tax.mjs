// TTC cents per MWh from the CRE residential Base CSV, row starting 01/08/2026.
// The regulator's reference volumes (2.2 and 4.0 MWh) are examples, not forecasts.
export const electricityProfiles = [
  { kva: 6, referenceKwh: 2200, centsPerMwh: 20010 },
  { kva: 9, referenceKwh: 4000, centsPerMwh: 19850 },
];
export const electricitySources = {
  tariffs:
    'https://www.cre.fr/documents/open-data/historique-des-tarifs-reglementes-de-vente-delectricite-pour-les-consommateurs-residentiels.html',
  csv: 'https://www.cre.fr/fileadmin/Documents/Open_data/Marches_de_detail/Option_Base.csv',
  profiles:
    'https://www.cre.fr/fileadmin/Documents/Rapports_et_etudes/2026/Rapport_Coherence_des_offres_2026.pdf',
  vat: 'https://entreprendre.service-public.gouv.fr/vosdroits/F37826',
  excise:
    'https://www.cre.fr/actualites/toute-lactualite/la-cre-propose-une-evolution-du-niveau-moyen-des-tarifs-reglementes-de-vente-de-lelectricite-de-25-ttc-au-1er-aout-2026.html',
};
export const electricityReferenceDate = '2026-08-01';
export const electricityBudget = {
  author: 'Équinoxe',
  year: 2027,
  grossBillions: 4.6,
  netBillions: 3.8,
  source:
    'https://parti-equinoxe.fr/wp-content/uploads/2026/11/Parti-Equinoxe-Contre-budget-2027.pdf#page=47',
};
const standardVatPermille = 200;
const referenceExciseCentsPerMwh = 3062;
export const electricityPolicies = [
  {
    author: 'Équinoxe',
    measure: 'mikolajczak-fiscalite-accise-electricite',
    revision: 1,
    source: 'equinoxe-contre-budget-2027',
    label: 'Accise à 12,04 €/MWh',
    status: 'Contre-budget du parti pour 2027',
    scopeNote: 'Effet sur la consommation seule, hors abonnement.',
    exciseCentsPerMwh: 1204,
  },
  {
    author: 'Selma Labib',
    measure: 'labib-fiscalite-tva-progressivite',
    revision: 1,
    source: 'labib-lettre-finances-2026',
    label: 'Suppression de la TVA',
    status: 'Lettre de campagne publiée le 26 octobre 2026',
    scopeNote:
      'Consommation seule, hors abonnement et avant l’impôt de remplacement dont le barème reste inconnu.',
    vatPermille: 0,
  },
  {
    author: 'Marine Le Pen',
    measure: 'lepen-climat-tva-energie',
    revision: 1,
    // Revision 2 adds the campaign booklet. The model still uses amendment I-635.
    reviewedRevision: 2,
    source: 'an-lepen-i635-tva-energies',
    label: 'TVA à 5,5 %',
    status: 'Amendement rejeté le 2 novembre 2026',
    scopeNote:
      'Consommation électrique seule, hors abonnement et autres énergies.',
    vatPermille: 55,
  },
];

export const maxAnnualKwh = 1_000_000;

// Price numerators are expressed in cents/kWh, with a common denominator
// for the reference and the alternative. Keep all intermediate values exact.
export function electricityRate(profile, policy) {
  const vat = 1000 + standardVatPermille;
  if ('vatPermille' in policy)
    return {
      reference: profile.centsPerMwh * vat,
      full: profile.centsPerMwh * (1000 + policy.vatPermille),
      denominator: 1000 * vat,
    };
  return {
    reference: profile.centsPerMwh * 1000,
    full:
      profile.centsPerMwh * 1000 +
      (policy.exciseCentsPerMwh - referenceExciseCentsPerMwh) * vat,
    denominator: 1_000_000,
  };
}

function roundPrice(numerator, denominator) {
  return Math.floor((numerator + denominator / 2) / denominator);
}

export function electricityComparison(kva, kwh, transmission = 100) {
  const profile = electricityProfiles.find((p) => p.kva === kva);
  if (
    !profile ||
    !Number.isSafeInteger(kwh) ||
    kwh < 0 ||
    kwh > maxAnnualKwh ||
    !Number.isInteger(transmission) ||
    transmission < 0 ||
    transmission > 100
  )
    return null;
  const current = roundPrice(kwh * profile.centsPerMwh, 1000);
  const alternatives = electricityPolicies.map((policy) => {
    const rate = electricityRate(profile, policy);
    // At partial transmission, round the hypothetical bill before showing the gap.
    const amount = roundPrice(
      kwh * (rate.reference * (100 - transmission) + rate.full * transmission),
      rate.denominator * 100,
    );
    return {
      measure: policy.measure,
      amount,
      difference: current - amount,
      fullDifference: current - roundPrice(kwh * rate.full, rate.denominator),
    };
  });
  return { current, alternatives };
}

export function electricityMixedExample() {
  const profile = electricityProfiles[0];
  const kwh = profile.referenceKwh;
  const [excisePolicy, , vatPolicy] = electricityPolicies;
  const { current, alternatives } = electricityComparison(profile.kva, kwh);
  const rate = electricityRate(profile, excisePolicy);
  const combined = roundPrice(
    kwh * rate.full * (1000 + vatPolicy.vatPermille),
    rate.denominator * (1000 + standardVatPermille),
  );
  return {
    kwh,
    combinedDifference: current - combined,
    separateDifferences:
      alternatives[0].fullDifference + alternatives[2].fullDifference,
  };
}
