import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { measureSchema } from '../src/lib/schema.mjs';

const data = (file) =>
  JSON.parse(
    readFileSync(new URL('../src/data/' + file, import.meta.url), 'utf8'),
  );
const translations = data('english-policy-translations.json');
const measures = data('measures.json');

test('English record details match the parsed source version', () => {
  const current = data('english-policy-details.json');
  const historical = data('english-policy-version-details.json');
  const details = { ...current, ...historical };
  const originals = new Map(measures.map((measure) => [measure.id, measure]));
  for (const { id, measureId, number, snapshot } of data('versions.json')) {
    if (!Object.hasOwn(historical, id)) continue;
    assert.ok(number < originals.get(measureId).revision, id);
    originals.set(id, {
      ...originals.get(measureId),
      ...snapshot,
      revision: number,
    });
  }
  const fingerprint = (values) =>
    createHash('sha256').update(JSON.stringify(values)).digest('hex');
  for (const [id, detail] of Object.entries(details)) {
    const measure = measureSchema.parse(originals.get(id));
    const refs = measure.sourceRefs;
    const summary = fingerprint([
      measure.revision,
      measure.scope,
      measure.title,
      measure.description,
      refs.map(({ sourceId, locator, fragment }) => [
        sourceId,
        locator,
        fragment ?? '',
      ]),
    ]);
    assert.equal(
      detail.from,
      fingerprint([
        summary,
        measure.edition,
        measure.beneficiaries,
        measure.timing,
        measure.financing,
        measure.metrics,
        measure.amounts,
        refs.map(({ fields }) => fields ?? []),
      ]),
      id,
    );
    assert.equal(detail.locators.length, refs.length, id);
  }
});

test('birthright citizenship is translated in the context of nationality', () => {
  for (const measure of measures) {
    const translation = translations[measure.id];
    if (!translation) continue;
    for (const [field, index] of [
      ['title', 1],
      ['description', 2],
    ]) {
      if (/\bdroit du sol\b/i.test(measure[field])) {
        assert.match(
          translation[index],
          /birthright citizenship|citizenship based on birth|based on birth in France/i,
          measure.id,
        );
      }
    }
  }
});

test('English proposals retain the direction of their French policy', () => {
  const cases = [
    [
      'philippe-enseignement-ia-par-niveau',
      /rules out using AI with pupils before lower secondary school/,
    ],
    [
      'polony-maintenir-france-union-europeenne',
      /rules out leaving the European Union/,
    ],
    [
      'groupe-rn-france-entreprend-hydrogene-nucleaire-bassins-industriels',
      /replace the carbon-intensive hydrogen.*with hydrogen produced using nuclear power/,
    ],
    [
      'attal-complement-plan-transition-fossiles',
      /replacing oil and gas with electricity/,
    ],
    [
      'fauvergue-unites-numeriques-stupefiants',
      /units to tackle online drug sales and work with digital platforms/,
    ],
    [
      'asselineau-renforcer-effectifs-police-et-crs',
      /increase staffing.*the 1960s for comparison.*no staffing target/,
    ],
  ];
  for (const [id, meaning] of cases)
    assert.match(translations[id][2], meaning, id);
});

test('reviewed translations preserve the cap, eligibility and stated positions', () => {
  const cases = [
    [
      'markovic-prix-courtes-dates-supermarches',
      /at half the usual price/,
      /half its usual price or less in the last 24 hours.*last eight days/,
    ],
    [
      'philippe-maintenir-montant-pensions',
      /^Rule out pension cuts/,
      /without cutting the pensions people receive/,
    ],
    [
      'philippe-reguler-installation-medecins-si-echec',
      /if talks fail/,
      /a year to negotiate locally.*If talks fail,.*only when another doctor leaves/,
    ],
    [
      'pic-contribution-transactions-financieres',
      /unrealised gains/,
      /up to 4 per 1,000 of the transaction value.*up to 1 per 10,000 of the notional value for derivatives/,
    ],
    [
      'pic-loi-migratoire-triennale-et-plafonds',
      /annual residence permit caps.*three-year law/,
      /exemption for people admitted under international protection/,
    ],
    [
      'melenchon-logements-tres-sociaux-plai',
      /140,000 homes for very low-income households/,
      /200,000 additional public homes a year, including 140,000 social rental homes/,
    ],
    [
      'retailleau-lr-formation-moduler-cpf-selon-cofinancement',
      /^Halve the training credits/,
      /only half the credits.*for a course the worker chose alone.*all their credits.*employer paid at least 20%/,
    ],
  ];
  for (const [id, expectedTitle, expectedSummary] of cases) {
    const [, title, summary, review] = translations[id];
    assert.match(title, expectedTitle, id);
    assert.match(summary, expectedSummary, id);
    assert.equal(review, 'reviewed', id);
  }
});

test('the French teacher pay proposal states the cumulative figure as a cap', () => {
  const measure = measures.find(
    ({ id }) => id === 'glucksmann-revaloriser-salaire-enseignants-10-25',
  );
  assert.match(
    measure.description,
    /10 % pour tous les enseignants sur le quinquennat.*jusqu’à 25 % pour un professeur des écoles en milieu de carrière/,
  );
});

test('French source corrections preserve the current measure and its documentary context', () => {
  const kazib = measures.find(({ id }) => id === 'kazib-travail-smic');
  const referendum = measures.find(
    ({ id }) => id === 'mlekuz-institutions-referendum-final',
  );

  assert.match(kazib.description, /2 000 € nets par mois.*6 novembre 2026/);
  assert.match(referendum.timing, /décembre 2028.*calendrier indicatif/);
  assert.match(
    referendum.description,
    /En cas de rejet.*jusqu’à deux nouveaux votes/,
  );
  assert.ok(
    referendum.sourceRefs.some(
      ({ sourceId }) => sourceId === 'mlekuz-programme-detaille',
    ),
  );
});

test('The previous teacher pay range remains available in the English history', () => {
  const versions = data('english-policy-versions.json');
  assert.match(
    versions['polony-hausse-remuneration-enseignants-vingt-trente-v2'][1],
    /raise teachers’ pay by 20% to 30%/i,
  );
});

test('English proposals keep the direction and scope of quantitative conditions', () => {
  const cases = [
    [
      'attal-depistage-pfas-captages',
      2,
      /500 networks with the worst leaks first.*one trillion litres a year by 2035.*€600 million/,
    ],
    [
      'lepen-reserver-apl-aux-francais',
      2,
      /13 September.*reserving APL housing assistance for French nationals.*15 November.*also included foreign nationals who have worked the equivalent of five full-time years in France/,
    ],
    [
      'retailleau-travail-fonds-production',
      2,
      /€200 million each from central government, the regions and EU funds/,
    ],
    [
      'lisnard-declarer-modifications-mineures-permis',
      2,
      /within three months.*no reasoned objection was made within 30 days/,
    ],
    [
      'attal-u2p-etudier-plafond-taux-reduit-is-petites-entreprises',
      2,
      /15% rate.*€100,000 as an example.*still being examined and costed/,
    ],
    [
      'lepen-cotisations-supplementaires-temps-partiel-sous-mi-temps',
      2,
      /raise employer contributions for jobs offering fewer than half the hours of a full-time job.*offer at least half the hours of a full-time job.*reduce involuntary part-time work/,
    ],
    [
      'retailleau-creer-quarante-mille-places-prison',
      2,
      /40,000 additional prison places.*interviewer asks.*within five years.*no explicit deadline/,
    ],
    [
      'roussel-franceinfo-financer-rachat-energeticiens-obligations-livret-a',
      2,
      /over 20 years.*market price.*discounted price.*government bonds.*Livret A savings rate/,
    ],
    [
      'mlekuz-institutions-referendum-final',
      2,
      /first referendum for December 2028.*If voters reject the text.*up to two further votes/,
    ],
    [
      'philippe-ffb-defiscaliser-transformation-bureaux-trois-ans',
      2,
      /three-year window.*convert office buildings into homes.*fully exempt from tax/,
    ],
    [
      'dupont-aignan-objectif-400000-logements-renoves-construits',
      2,
      /both new homes and properties renovated through his one-euro home scheme towards the annual target of 400,000/,
    ],
    [
      'lepen-limiter-aides-alternance-bac-plus-trois',
      2,
      /up to and including three years after the baccalaureate/,
    ],
    [
      'glucksmann-avancer-departs-metiers-penibles',
      2,
      /cleaners and construction workers.*rules out a retirement age of 60 for everyone/,
    ],
    [
      'tondelier-vegetalisation-300-30-3',
      2,
      /within 300 metres.*at least 30%.*in summer.*at least three trees/,
    ],
    [
      'zemmour-ne-pas-renouveler-titres-sejour-apres-condamnation',
      2,
      /renew residence permits for people convicted in the previous ten years/,
    ],
    [
      'glucksmann-revaloriser-salaire-enseignants-10-25',
      2,
      /10% pay rise for all teachers over the five-year presidential term.*mid-career primary school teacher.*up to 25%.*€6 billion/,
    ],
    [
      'retailleau-lr-normes-passeport-securite-quinze-jours',
      2,
      /15-day training course valid for five years/,
    ],
    [
      'retailleau-lr-normes-limiter-report-conges-acquis-maladie',
      1,
      /paid leave accrued during sick leave to 15 months/,
    ],
    [
      'melenchon-atteindre-5-gw-hydrolien-2050',
      1,
      /5 GW of tidal-stream power by 2050/,
    ],
    [
      'retailleau-lr-formation-vae-six-mois-formateurs',
      2,
      /at least ten years.*in six months.*mandatory placement/,
    ],
    [
      'retailleau-lr-foncier-orienter-tse-vers-foncier-economique',
      2,
      /at least 80%.*subject to a commitment to transfer the site/,
    ],
    [
      'revillon-apreval-faire-contribuer-travail-couts-detention',
      2,
      /solitary confinement and could leave it by resuming work/,
    ],
    [
      'patriotes-tva-carburants-55-sortie-ue',
      2,
      /cutting fuel VAT from 20% to 5\.5%, conditional on leaving the EU/,
    ],
    [
      'groupe-rn-part-rsa-aah-reparation-degradations',
      2,
      /one tenth of each payment.*at least 90% of the standard RSA amount/,
    ],
    [
      'polony-hausse-remuneration-enseignants-vingt-trente',
      1,
      /raise teachers’ pay by at least 20%/i,
    ],
    [
      'polony-hausse-remuneration-enseignants-vingt-trente',
      2,
      /mid-career teachers.*previously suggested a range of 20% to 30%.*no upper limit/i,
    ],
    [
      'zemmour-equilibre-budgetaire-2032',
      2,
      /€280 billion a year by 2032.*€140 billion to funding tax cuts and €140 billion to reducing the deficit/,
    ],
    [
      'tondelier-livret-renforcer-representation-salaries-conseils',
      2,
      /compulsory from 250 employees.*at least one third.*more than 1,000 employees.*at least half.*more than 5,000/,
    ],
    [
      'retailleau-nov29-plafonner-ecart-pension-transition-reforme-retraites',
      2,
      /3% in either direction in 2028, 6% in 2029 and 12% in 2030/,
    ],
    [
      'retailleau-rassembler-les-aides-non-contributives-sur-un-compte-individuel',
      2,
      /70% of the take-home minimum wage per adult.*Retirement pensions and unemployment benefits would also be left out/,
    ],
    [
      'retailleau-instaurer-un-revenu-familial-de-240-euros-par-mois-et-par-enfant-mineur',
      2,
      /legal residence in France and at least five years of employment or self-employment/,
    ],
    [
      'tondelier-livret-exonerations-cotisations-relever-bas-salaires',
      2,
      /raise the pay of workers earning less than €2,000 a month after deductions/,
    ],
    [
      'tondelier-livret-conge-accueil-enfant-16-semaines',
      2,
      /100% of base monthly salary.*three months per parent, paid at 80% of income/,
    ],
    [
      'pic-plafonner-saisies-bancaires',
      2,
      /balance on the day of the first seizure.*except for maintenance debts.*1% of the amount seized/,
    ],
    [
      'retailleau-conditionner-commande-huit-epr2-avancement',
      1,
      /eight more EPR2 reactors if work on the first six is on track/,
    ],
    [
      'lisnard-economies-premiere-annee-regime',
      1,
      /€80 billion in the first year and by €200 billion a year/,
    ],
    [
      'ecologistes-ouvrir-la-garantie-dautonomie-des-18-ans-aux-jeunes-independants',
      1,
      /aged 18 and over who are independent for tax purposes/,
    ],
    [
      'ecologistes-programme-maintenir-echeances-location-logements-f-et-e',
      2,
      /cut the rent by 30% temporarily and commit to renovations within two years/,
    ],
    [
      'ecologistes-plafonner-les-depassements-des-specialistes-a-la-moitie-du-tarif-de-la-secur',
      2,
      /could not charge extra fees to households in the lower half of the income distribution/,
    ],
    [
      'darboux-visa-travail-certification-contrat',
      2,
      /6 to 18 months of training, including 300 hours of French.*passing the certification and having a pre-signed contract with a French employer/,
    ],
    [
      'retailleau-lr-degressivite-et-rechargement-chomage-hauts-revenus',
      2,
      /minimum period in work needed to renew entitlement to nine or twelve months/,
    ],
    [
      'ecologistes-programmer-la-sortie-des-pesticides-de-synthese-et-des-engrais-azotes-dici-2',
      1,
      /^Plan to phase out synthetic pesticides and nitrogen fertilisers by 2050$/,
    ],
    [
      'villepin-rapprocher-les-factures-delectricite-du-cout-de-production-du-parc-francais',
      2,
      /95% of each household and business electricity bill/,
    ],
    [
      'ps-viser-un-maximum-de-19-eleves-par-classe',
      2,
      /down from 22\.4 to 18\.2 pupils per class over ten years/,
    ],
    [
      'melenchon-revenir-liquidation-fret-sncf',
      1,
      /^Reverse the liquidation of Fret SNCF$/,
    ],
    [
      'melenchon-interdire-coupures-internet-telephonie-impayes',
      1,
      /^Ban internet and phone disconnections for unpaid bills$/,
    ],
    [
      'melenchon-budget-2027-retablir-cvae-grandes-entreprises',
      2,
      /reinstating the levy for the largest companies would raise €3 billion/,
    ],
    [
      'melenchon-creer-livret-epargne-production',
      2,
      /three, five or ten years, with a guaranteed return above inflation/,
    ],
    [
      'dupont-aignan-travail-commande',
      2,
      /no more than 50% higher than that of the foreign equivalent/,
    ],
    [
      'dupont-aignan-travail-participation',
      2,
      /one percentage point for every five-point increase.*total tax cut of ten points/,
    ],
    [
      'mikolajczak-revoir-le-remboursement-des-medicaments-selon-leur-service-medical-rendu',
      2,
      /stop reimbursing medicines rated as having low clinical benefit.*cut the reimbursement rate.*from 30% to 15%/,
    ],
    [
      'mikolajczak-porter-a-0-5-le-taux-de-la-taxe-sur-les-transactions-financieres',
      2,
      /raise the rate from 0.4% to 0.5%/,
    ],
    [
      'branco-voie-plafonner-aides-agricoles-par-actif',
      1,
      /€70,000 per agricultural worker/,
    ],
    [
      'revillon-apreval-plafond-citoyennete-et-cessions',
      2,
      /60 million as an example ceiling, with people under 20 excluded from the count/,
    ],
    [
      'renaissance-instaurer-un-conge-de-naissance-de-six-mois-mieux-remunere',
      2,
      /paid at 70% of the statutory social security ceiling.*could not be extended beyond six months/,
    ],
    [
      'groupe-rassemblement-national-exiger-un-pointage-mensuel-a-france-travail-pour-toucher-l',
      2,
      /need to check in once a month with the public employment service to keep receiving payments/,
    ],
    [
      'retailleau-lr-agriculture-maintenir-gazole-et-negocier-biocarburants',
      2,
      /wait for viable alternatives before phasing out off-road diesel.*current EU biofuel blending cap of about 7%/,
    ],
    [
      'retailleau-lr-agriculture-etiqueter-origine-ingredients-10-pour-cent',
      1,
      /ingredients that make up at least 10%/,
    ],
  ];
  for (const [id, field, meaning] of cases) {
    assert.match(translations[id][field], meaning, id);
    assert.equal(translations[id][3], 'reviewed', id);
  }
});

test('English dossier summaries state the figures and their separate conditions', () => {
  const cases = [
    [
      'glucksmann-ppj-tva-produits-sains-et-boissons-sucrees',
      /reduced VAT rate.*A or B.*organic or local.*20% rate for drinks with added sugar or sweeteners/,
    ],
    [
      'retailleau-retraites-1',
      /7% for each year of retirement before 65.*14% at 63 and 7% at 64.*still be prorated.*without specifying that it was an annual rate/,
    ],
    [
      'place-publique-aide-urgence-energie-carburants',
      /€500 or €200 depending on household income.*no threshold/,
    ],
  ];
  const curated = data('english-v1.json').policies;
  for (const [id, meaning] of cases)
    assert.match(curated[id]?.summary ?? translations[id][2], meaning, id);
});

test('reviewed pension summaries keep thresholds and contribution conditions', () => {
  for (const [id, summary] of [
    [
      'lepen-cantonner-trimestres-chomage',
      /up to four quarters of unemployment without contributions.*an 11% contribution to qualify for more quarters.*did not specify the contribution base/,
    ],
    [
      'philippe-retraites-2',
      /disability \(55\), permanent incapacity \(60\) and invalidity \(62\).*one in three people in France could retire before 65/,
    ],
    [
      'retailleau-retraites-2',
      /alongside the pay-as-you-go scheme.*split a contribution of 1% of pay up to the social security earnings ceiling/,
    ],
    [
      'lisnard-age-legal-65-ans-43-ans-et-demi-cotisation',
      /confirmed the age of 65 and corrected the interviewer’s figure of 45 years to 43 and a half/,
    ],
  ]) {
    assert.equal(translations[id][3], 'reviewed', id);
    assert.match(translations[id][2], summary, id);
  }
});

test('English summaries distinguish public bodies from individual office holders', () => {
  for (const id of [
    'philippot-institutions-commissariat-numerique',
    'hatchikian-publication-frais-elus-et-cabinets-commissariat',
  ]) {
    const [, title, summary] = translations[id];
    assert.match(title, /\bcommission\b/i, id);
    assert.match(summary, /\bcommission\b/i, id);
    assert.doesNotMatch(title + ' ' + summary, /\bcommissioner\b/i, id);
  }
  assert.match(
    translations[
      'melenchon-feminisme-cellule-urgence-commissariat-victimes'
    ][1],
    /police station/i,
  );
});

test('English housing proposals distinguish land leases from joint ownership', () => {
  const [, title, summary] =
    translations['glucksmann-developper-bail-reel-solidaire-acces-propriete'];
  assert.match(summary, /own the home and lease the land/i);
  assert.doesNotMatch(title + ' ' + summary, /shared[- ]equity/i);
  assert.match(
    translations['tinland-mobiliser-logements-vides'][1],
    /temporary accommodation and permanent housing/i,
  );
});
