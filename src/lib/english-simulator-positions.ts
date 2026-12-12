import type { EverydayCoverage } from './everyday-data';

const notes: Record<string, Record<string, string>> = {
  'temps-de-travail': {
    'attal-semaine-quatre-jours-heures-mensuelles':
      'Spread the same monthly hours over four days a week where the work allows it.',
    'arthaud-reduire-journees-cadences-canicule':
      'Shorten the working day and slow the pace during extreme heat. The proposal does not specify how many hours people would work each week.',
    'melenchon-travail-2':
      'Keep the general 35-hour week, move arduous and night work to 32 hours and then extend the shorter week by collective agreement.',
    'philippe-travail-1':
      'Let each business set hours by agreement. The 35- and 37-hour thresholds determine eligibility for contribution relief.',
    'philippe-social-reprise-parentale':
      'After parental leave, allow parents to work 80% of their usual hours at full pay for two months.',
    'branco-voie-fixer-objectifs-heures-et-emploi-jeunes':
      'The programme targets an average of 1,800 hours worked per worker. Individual workers would have no obligation to work that number under this target.',
  },
  smic: {
    'tondelier-travail-1': 'A target of €2,000 gross a month from 2027.',
    'becht-contrat-travail-unique-transferable':
      'The portable employment contract would guarantee at least the minimum wage. The statutory rate would remain the benchmark.',
    'villepin-reserver-aux-partenaires-sociaux-certains-choix-sur-les-salaires-et-le-temps-de':
      'Give unions and employers responsibility for the annual minimum wage adjustment under a constitutional charter yet to be defined.',
    'philippe-travail-2':
      'The programme estimates an annual gain over €1,000 for a minimum-wage employee working two hours of overtime each week under the proposed rules. The gain depends on hours and exemptions. The current minimum wage is the benchmark.',
  },
  carburants: {
    'roussel-novembre-tva-energie-55':
      'In the November remarks, apply 5.5% VAT to petrol, gas and electricity.',
    'villepin-carte-mobilite-rurale':
      'Mayors of municipalities under 3,500 residents would distribute €100 cards based on income and need, working with local filling stations.',
    'patriotes-reduire-accise-carburants-20-centimes':
      'The March 2026 plan would cut excise on petrol and diesel by €0.20 per litre.',
    'patriotes-tva-carburants-55-sortie-ue':
      'Les Patriotes make the VAT rate conditional on leaving the EU.',
  },
  loyers: {
    'lepen-logement-foncier-public':
      'Make public land available free of charge to build rent-controlled housing. The measure applies to these new homes.',
    'place-publique-extension-visale-public-duree':
      'Open Visale to more tenants and extend the duration of cover against unpaid rent.',
    'philippe-reexaminer-chaque-annee-le-revenu-des-locataires-du-parc-social':
      'Review social tenants’ incomes every year and charge a rent supplement above the income ceilings.',
    'retailleau-lr-logement-surloyer-solidarite-premier-euro-depassement':
      'Apply the social housing rent supplement from the first euro above the income limit. The party would retain a total housing cost cap of 30% of household resources.',
    'melenchon-creer-des-logements-publics-intergenerationnels-a-loyer-reduit':
      'Create low-rent public housing where different generations would share services and communal spaces.',
    'darboux-logements-etudiants-50000':
      'Build 50,000 homes for students at affordable rents.',
  },
  'allocations-familiales': {
    'retailleau-instaurer-un-revenu-familial-de-240-euros-par-mois-et-par-enfant-mineur':
      'Pay €240 a month for each child under 18 from the first child, replacing twelve schemes including family allowances. The proposal requires lawful residence in France and at least five years in work.',
    'retailleau-doubler-le-revenu-familial-pour-le-troisieme-enfant':
      'Under the proposed family income, pay €480 a month for the third child under 18 and €240 for each of the first two.',
    'tinland-soutien-financier-familles':
      'Raise family benefits and the family tax allowance. The €1,000 figure is for a separate birth grant.',
  },
  'impot-sur-le-revenu': {
    'durif-supprimer-fiscalite':
      'The programme proposes abolishing all taxes. It does not specify rates for any replacement taxes.',
    'retailleau-moduler-la-deduction-des-interets-immobiliers-selon-le-nombre-denfants':
      'Deduct 50% of mortgage interest on the main home with one dependent child under 18, 75% with two and 100% with three or more. Eligible interest would be capped using an official reference rate.',
    'retailleau-instaurer-un-revenu-familial-de-240-euros-par-mois-et-par-enfant-mineur':
      'The family payment would replace France’s family-based tax calculation among other measures. It would be deducted from tax withheld at source or paid by the tax authority. Households would need a child under 18 and to meet residence and employment conditions.',
  },
  'consultation-medicale': {
    'becht-porter-progressivement-la-consultation-du-generaliste-a-40-euros':
      'Gradually raise the fee for a GP visit to €40, including preventive care. The proposal does not say how much patients would get back under each fee arrangement.',
    'villepin-reste-charge-selon-revenu':
      'Cap annual out-of-pocket spending according to income. The programme does not say how the cap would vary with income.',
    'branco-referendum-depassements-honoraires':
      'Tighten limits on extra medical fees and hold a referendum on abolishing them. The proposed limit is unspecified.',
    'ecologistes-plafonner-les-depassements-des-specialistes-a-la-moitie-du-tarif-de-la-secur':
      'Cap specialists’ extra fees at half the statutory reimbursement rate and prohibit them for the lower-income half of households.',
    'batho-ppl-deserts-medicaux-sans-majoration-medecin-traitant':
      'Delphine Batho co-sponsored and voted for removing the reimbursement penalty for patients who report that no doctor will take them on.',
    'durif-soins-gratuits':
      'The programme backs free healthcare without saying which treatments it would cover or how patients would be reimbursed.',
    'roussel-secu-generaliser-tiers-payant':
      'Expand direct billing to reduce what patients have to pay upfront. The change concerns when the patient pays.',
    'bonnal-augmenter-franchises-medicales-participations':
      'Increase medical deductibles and flat patient charges. The proposal does not say how much patients would pay.',
    'tinland-soins-gratuits':
      'Aim for free healthcare, explicitly including unemployed, older and vulnerable people. The rates have yet to be specified.',
    'saforcada-charte-evaluer-franchises-et-tiers-payant-cible':
      'Assess skipped treatment linked to deductibles, flat charges and supplementary insurance. Then target direct billing to reduce upfront costs.',
  },
  'abonnement-transports': {
    'roussel-mobilites-renforcer-prise-en-charge-abonnements':
      'Increase employer support for travel passes. The booklet cites examples of employers covering 75% of the cost but proposes no standard rate.',
    'ecologistes-creer-un-abonnement-climat-mensuel-pour-les-transports-collectifs':
      'An income-related monthly or annual pass would cover trains, metro, buses and bike sharing. No prices are given.',
    'place-publique-ticket-climat-transports-quotidiens':
      'Offer a national travel pass at a flat rate, initially for young people and those in financial hardship. The plan does not set a price.',
    'attal-social-2':
      'The single-parent card would offer transport benefits. The programme does not say how much cardholders would save.',
    'glucksmann-pass-mobilite-jeunes':
      'A sustainable mobility pass would cost €1 a day for under-25s. Raphaël Glucksmann and Yannick Jadot’s booklet leaves open which networks would be covered.',
    'villepin-relier-chaque-prefecture-a-ses-sous-prefectures-par-un-service-quotidien':
      'Provide daily services between prefectures and subprefectures at a common price per kilometre. The programme does not specify the fare per kilometre.',
    'saforcada-charte-tarification-sociale-services-parents-isoles':
      'Extend fare discounts for single parents. The proposal does not say how much they would pay.',
    'renaissance-climat-titre-transport-unique-regional':
      'Introduce a single ticket for travel across each region. The document does not say how much a travel pass would cost.',
    'hatchikian-participation-transports-cantines-cumul-aides':
      'End free transport and school meals in the schemes covered when total support exceeds €2,000 a month. Households would contribute towards the actual cost.',
  },
  creche: {
    'attal-social-livret-creches':
      'Use a savings account to finance additional nursery places. The campaign does not say whether parents would pay different fees.',
    'attal-social-2':
      'Use the single-parent card to make it easier to obtain childcare. The details are still open.',
    'retailleau-relever-les-aides-de-lemployeur-pour-la-garde-denfants':
      'Raise the annual exemption cap for employer childcare aid to €7,000 per employee. Employers would decide whether to pay the support.',
    'becht-accueil-enfants-periscolaire':
      'Expand nurseries and childminder support centres. The proposal makes before- and after-school care free.',
    'ps-conges-parentaux-egaux-garde':
      'Create a public early years service that guarantees a childcare option for every child.',
    'ps-statut-familles-monoparentales':
      'Give single parents childcare entitlements, including access to nurseries, and offer childcare with adapted hours.',
    'glucksmann-creer-statut-familles-monoparentales-garde-et-pensions':
      'Raphaël Glucksmann would give single-parent families priority for nursery places and offer them more flexible childcare hours.',
    'tinland-conge-parental-et-garde':
      'Raise childcare support and increase public childcare provision. The programme does not say how much support families would receive or how many places would be available.',
    'attal-social-professionnels-enfance':
      'Train 200,000 early years workers by 2030 to enable nurseries to add places. The figure counts workers trained.',
    'retailleau-ouvrir-avance-immediate-petite-enfance-apa-pch':
      'Remove barriers to immediate advances of the tax credit for certain personal services for children under six.',
    'saforcada-charte-tarification-sociale-services-parents-isoles':
      'Give single parents childcare priority during a hospital stay or an imposed change in working hours.',
  },
  'premier-achat-immobilier': {
    'dupont-aignan-financement-supprimer-droits-mutation-premier-achat':
      'Waive property transfer taxes for first-time buyers. The text does not say whether limits on income or purchase price would apply.',
    'lepen-tenir-compte-des-loyers-pour-rachat-hlm':
      'Let social tenants count rent they have already paid towards the deposit if they buy their home.',
    'philippe-simplifier-la-vente-des-hlm-aux-locataires-occupants':
      'Simplify sales of social homes to sitting tenants and use the proceeds for new construction.',
    'villepin-logement-social-cooperatif':
      'Co-operative social housing status would help households build a deposit for a later purchase in the private market.',
    'place-publique-developper-bail-reel-solidaire-a-grande-echelle':
      'Separate ownership of the building and land to make homes affordable to more buyers.',
    'ps-deduire-une-partie-des-loyers-du-prix-dachat-pour-acceder-a-la-propriete':
      'Let tenants deduct some rent from the price after a period of renting. The qualifying period and deductible share are open.',
    'dlf-location-accession-sociale':
      'Double the discount per year of renting under affordable rent-to-own and restore eligibility for housing benefit.',
    'roussel-developper-laccession-sociale-par-les-offices-fonciers-solidaires':
      'Expand community land leases subject to an income test while keeping the land in public ownership.',
    'saforcada-prets-garantis-premiere-famille-accession':
      'Use guaranteed loans and a first-family loan, including after a first birth, to help lower-income households without a sufficient deposit buy a home.',
    'hatchikian-construire-million-maisons-accession':
      'Build two-bedroom houses with gardens in less densely populated areas, cap rents at €500 and offer a route into ownership after occupancy.',
  },
  electricite: {
    'retailleau-lr-electricite-elargir-heures-creuses-prix-incitatif':
      'Extend off-peak hours and increase their price advantage. The calculation of tax proposals uses the Base tariff as its starting example.',
    'glucksmann-social-1':
      'The campaign booklet promises a €500 energy voucher for six million families and €200 for ten million middle-income families.',
    'mikolajczak-social-cheque-energie':
      'Équinoxe’s alternative budget estimates about seven million recipient households and an average voucher of about €285.',
    'hatchikian-supprimer-cheque-energie':
      'Replace the voucher with a price cut that the programme expects from renationalising the energy sector. It does not estimate how much households would save.',
  },
  retraite: {
    'hatchikian-retraites-planchers-cotisation':
      'The programme sets two conditions, ten years of contributions for a minimum pension and twenty years of contributions in France to qualify for a pension. It does not explain how the two rules would work together.',
  },
};

export function englishSimulatorPositions(
  key: string,
  coverage: EverydayCoverage,
) {
  return coverage.positions.map((position) => ({
    ...position,
    detail: notes[key]?.[position.measure],
    detailLanguage: 'en' as const,
  }));
}
