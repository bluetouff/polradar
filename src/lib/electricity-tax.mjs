// TTC cents per MWh and per year from the CRE Base CSV, starting 01/08/2026.
export const electricityCaseProfiles = [
  {
    kva: 6,
    referenceKwh: 2200,
    centsPerMwh: 20010,
    annualSubscriptionCents: 19081,
  },
  {
    kva: 9,
    referenceKwh: 4000,
    centsPerMwh: 19850,
    annualSubscriptionCents: 23984,
  },
];
export const electricityProfiles = [
  ...electricityCaseProfiles,
  { kva: 3, centsPerMwh: 20010, annualSubscriptionCents: 14576 },
  { kva: 12, centsPerMwh: 19850, annualSubscriptionCents: 28686 },
  { kva: 15, centsPerMwh: 19850, annualSubscriptionCents: 33057 },
];
// The HC/HP CRE export provides the annual subscription with additional decimals.
// Its fixed part is rounded once to the cent, before adding it to the variable part.
export const electricityPeakOffPeakProfiles = [
  [3, 14576],
  [6, 19081],
  [9, 23984],
  [12, 28686],
  [15, 33057],
  [18, 37580],
  [24, 47316],
  [30, 56143],
  [36, 65069],
].map(([kva, annualSubscriptionCents]) => ({
  kva,
  annualSubscriptionCents,
  centsPerMwh: 21420,
  offPeakCentsPerMwh: 15890,
}));
export const electricitySources = {
  tariffs:
    'https://www.cre.fr/documents/open-data/historique-des-tarifs-reglementes-de-vente-delectricite-pour-les-consommateurs-residentiels.html',
  csv: 'https://www.cre.fr/fileadmin/Documents/Open_data/Marches_de_detail/Option_Base.csv',
  peakOffPeakCsv:
    'https://www.cre.fr/fileadmin/Documents/Open_data/Marches_de_detail/Option_HPHC.csv',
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

export function electricityCombinedRate(profile) {
  const [excisePolicy, , vatPolicy] = electricityPolicies;
  const exciseRate = electricityRate(profile, excisePolicy);
  const referenceVatFactor = 1000 + standardVatPermille;
  return {
    reference: exciseRate.reference * referenceVatFactor,
    full: exciseRate.full * (1000 + vatPolicy.vatPermille),
    denominator: exciseRate.denominator * referenceVatFactor,
  };
}

function electricityAmount(volumes, selectRate, transmission) {
  let total = 0n;
  let denominator = 1n;
  for (const { volume, centsPerMwh } of volumes) {
    const rate = selectRate({ centsPerMwh });
    total +=
      BigInt(volume) *
      (BigInt(rate.reference) * BigInt(100 - transmission) +
        BigInt(rate.full) * BigInt(transmission));
    denominator = BigInt(rate.denominator) * 100n;
  }
  return Number((total + denominator / 2n) / denominator);
}

export function electricityComparison(
  kva,
  kwh,
  transmission = 100,
  {
    offPeakKwh = /** @type {number | null} */ (null),
    includeSubscription = false,
  } = {},
) {
  const profiles =
    offPeakKwh === null ? electricityProfiles : electricityPeakOffPeakProfiles;
  const profile = profiles.find((p) => p.kva === kva);
  if (
    !profile ||
    !Number.isSafeInteger(kwh) ||
    kwh < 0 ||
    kwh > maxAnnualKwh ||
    !Number.isInteger(transmission) ||
    transmission < 0 ||
    transmission > 100 ||
    (offPeakKwh !== null &&
      (!Number.isSafeInteger(offPeakKwh) || offPeakKwh < 0 || offPeakKwh > kwh))
  )
    return null;
  const volumes = [
    { volume: kwh - (offPeakKwh ?? 0), centsPerMwh: profile.centsPerMwh },
  ];
  if (offPeakKwh !== null && 'offPeakCentsPerMwh' in profile)
    volumes.push({
      volume: offPeakKwh,
      centsPerMwh: profile.offPeakCentsPerMwh,
    });
  const subscription = includeSubscription
    ? profile.annualSubscriptionCents
    : 0;
  const current =
    electricityAmount(volumes, electricityCombinedRate, 0) + subscription;
  const alternatives = electricityPolicies.map((policy) => {
    // At partial transmission, round the hypothetical bill before showing the gap.
    const rate = (profile) => electricityRate(profile, policy);
    const amount =
      electricityAmount(volumes, rate, transmission) + subscription;
    return {
      measure: policy.measure,
      amount,
      difference: current - amount,
      fullDifference:
        current - electricityAmount(volumes, rate, 100) - subscription,
    };
  });
  const combined =
    electricityAmount(volumes, electricityCombinedRate, transmission) +
    subscription;
  return {
    current,
    subscription,
    alternatives,
    combined,
    combinedDifference: current - combined,
  };
}

export function electricityMixedExample() {
  const profile = electricityCaseProfiles[0];
  const kwh = profile.referenceKwh;
  const { combinedDifference, alternatives } = electricityComparison(
    profile.kva,
    kwh,
  );
  return {
    kwh,
    combinedDifference,
    separateDifferences:
      alternatives[0].fullDifference + alternatives[2].fullDifference,
  };
}
