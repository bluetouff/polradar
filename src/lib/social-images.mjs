import { articleIllustration, artworkPath } from './article-illustrations.mjs';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { francePath, projectFrance } from './campaign-visuals-view.mjs';
import { divergenceGroups } from './divergences.mjs';
import { householdSimulators } from './household-simulators.mjs';
import { digitalMeasureIds } from './digital-topics.mjs';
import {
  briefIllustrationFor,
  briefIllustration,
} from './brief-illustrations.mjs';
import { parsePortraits, portraitForShare } from './portrait-schema.mjs';
import { economyUnitLabel, labelPeriod } from './economy.mjs';
import {
  electricityComparison,
  electricityPolicies,
  electricityProfiles,
} from './electricity-tax.mjs';
const read = (name) =>
  JSON.parse(readFileSync(resolve('src/data', `${name}.json`), 'utf8'));
// Astro executes a bundled copy in dist/.prerender. Build inputs stay in the
// project root, where the documented npm commands and CI run.
if (
  JSON.parse(readFileSync(resolve('package.json'), 'utf8')).name !== 'polradar'
)
  throw Error('Exécuter la génération OG depuis la racine de Polradar');
const version = '?v=noir-1';
const englishBriefs = read('english-briefs');
function englishBriefImage(path) {
  const id = /^\/en\/briefs\/([a-z0-9-]+)\/$/.exec(path)?.[1];
  if (!id || !Object.hasOwn(englishBriefs, id)) return;
  const illustration = briefIllustration(id);
  if (!illustration) return;
  return {
    ...illustration,
    url: '/partage/briefs/' + id + '.png',
    alt: 'Polradar · ' + englishBriefs[id][1],
  };
}
const people = read('candidates');
const measures = read('measures'),
  candidates = people.filter((person) => !person.withdrawnOn),
  themes = read('themes');
const current = measures.filter((m) => m.scope !== 'archive');
const sources = read('sources'),
  versions = read('versions'),
  evolution = read('proposal-evolution');
const finance = read('financing-maps'),
  budgets = read('programme-budgets'),
  agenda = read('campaign-agenda');
const votes = read('legislative-votes'),
  polls = read('polls'),
  markets = read('prediction-markets');
const watch = read('watch'),
  events = read('events'),
  airtime = read('airtime');
const ches = read('ches-france-2024');
const curatedComparisons = read('divergence-positions');
const quantitativeComparisons = divergenceGroups(
  measures.filter((m) => candidates.some((c) => c.id === m.candidate)),
  candidates,
  themes,
);
const number = (n) => n.toLocaleString('fr-FR');
const counts = (rows, key) =>
  [...new Set(rows.map((r) => r[key]))].map((label) => ({
    label,
    value: rows.filter((r) => r[key] === label).length,
  }));
const themeBars = themes
  .map((t) => ({
    label: t.label,
    value: current.filter((m) => m.theme === t.id).length,
  }))
  .sort((a, b) => b.value - a.value);
const instituts = counts(polls, 'institute').sort((a, b) => b.value - a.value);
const programme = budgets.profiles
  .find((p) => p.candidate === 'lisnard')
  .entries.find((e) => e.id === 'lisnard-economies');
const smic = evolution.tracks
  .find((t) => t.id === 'melenchon-smic')
  .stateIds.map((id) => evolution.states.find((s) => s.id === id));
const communeIds = new Set(agenda.events.map((e) => e.city).filter(Boolean));
const chartMap = {
  path: francePath(read('france-map').rings),
  points: agenda.cities
    .filter((c) => communeIds.has(c.id))
    .map((c) => ({ ...projectFrance(c.coordinates), name: c.name })),
};
const functions = [
  ['mesures', 'Mesures', current.length],
  ['candidats', 'Candidats', candidates.length],
  ['evolution', 'États datés', evolution.states.length],
  ['financements', 'Cartes financières', finance.maps.length],
];
const bars = (rows, unit = 'fiches dans le corpus') => ({
  kind: 'bars',
  rows,
  unit,
});
const electricityProfile = electricityProfiles[0];
const householdElectricity = electricityComparison(
  electricityProfile.kva,
  electricityProfile.referenceKwh,
);
const tiles = (rows, label) => ({
  kind: 'tiles',
  rows: rows.map(([label, value]) => ({ label, value: number(value) })),
  label,
});
const communes2022 = read('communes-2022');
const retirement = read('retirement-comparison');
const digitalTopics = read('digital-topics');
// Match the records displayed by digital-data, including after a withdrawal.
const activeCandidateIds = new Set(candidates.map(({ id }) => id));
const activeRecordIds = new Set(
  current.filter((m) => activeCandidateIds.has(m.candidate)).map((m) => m.id),
);
const digitalRecordCount = (topic) =>
  digitalMeasureIds(topic).filter((id) => activeRecordIds.has(id)).length;
const expressionTopic = digitalTopics.find(
  (topic) => topic.id === 'liberte-expression',
);
const digitalComparison = read('digital-comparison');
const digitalLaw = read('digital-law');
const economy = read('economy-series');
const seriesById = new Map(
  read('economy').series.map((series) => [series.id, series.observations]),
);
const portraitById = new Map(
  parsePortraits(read('portraits'), people).map((portrait) => [
    portrait.candidate,
    portrait,
  ]),
);
const statements = read('economic-statements');
const publicAccounts = read('budget');
const generation1969 = retirement.cohorts.find(
  (row) => row.id === '1969-et-apres',
);
/** @type {Array<[string, string, string, string, string, string, Record<string, any>]>} */
const defs = [
  [
    'edition-en',
    '/en/',
    'France · 2027 presidential election',
    'Candidates, proposals\nand polls',
    'Compare the candidates’ plans and check the original sources.',
    'navy',
    {
      kind: 'document',
      rows: ['Candidate profiles', 'Campaign proposals', 'Polling sources'],
    },
  ],
  [
    'echiquier',
    '/echiquier/',
    'France · Chapel Hill Expert Survey',
    'Échiquier\npolitique',
    'Les partis en 2024 et les positions publiées pour 2027.',
    'navy',
    {
      kind: 'party-plane',
      parties: ches.parties.map((p) => ({
        name: p.label,
        x: p.lrecon,
        y: p.galtan,
      })),
    },
  ],
  [
    'retraites-droit',
    '/comparer/retraites/',
    'Ce qui changerait',
    'Retraites et\ndroit en vigueur',
    'Trois programmes comparés au régime général.',
    'navy',
    tiles(
      [
        ['Âge légal · ans', generation1969.ageMonths / 12],
        ['Durée · trimestres', generation1969.quarters],
        ['Taux plein · ans', retirement.automaticAgeMonths / 12],
        ['Programmes', retirement.programmes.length],
      ],
      'Règles actuelles · génération 1969 et après',
    ),
  ],
  [
    'territoires',
    '/territoires/',
    'Données territoriales',
    'Les chiffres\nde ma commune',
    'Logements, accès aux généralistes et participation.',
    'sage',
    tiles(
      [
        ['Codes SRU', Object.keys(read('territoires/sru')).length],
        ['Codes DREES', Object.keys(read('territoires/apl')).length],
        ['Départements', read('territoires/departements').length],
        ['Élection', 2022],
      ],
      'Insee, DREES et ministère du Logement',
    ),
  ],
  [
    'simulateurs',
    '/economie/simulateurs/',
    'Règles et propositions',
    'Les simulateurs\ndu quotidien',
    'Salaire, impôt, dépenses, santé et retraite.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Salaire et temps de travail',
        'Factures et logement',
        'Famille, santé et retraite',
      ],
    },
  ],
  ...householdSimulators.map(
    (entry) =>
      /** @type {[string, string, string, string, string, string, Record<string, any>]} */ ([
        'simulateur-' + entry.id,
        '/economie/simulateurs/' + entry.id + '/',
        'Mon quotidien',
        entry.title,
        entry.summary,
        'sage',
        {
          kind: 'document',
          rows: [entry.baseline.label, entry.resultTitle],
        },
      ]),
  ),
  [
    'electricite-taxes',
    '/economie/simulateurs/electricite/',
    'Tarif Bleu · Août 2026',
    'Les taxes sur\nvotre électricité',
    'Pour 2 200 kWh en un an, option Base 6 kVA, hors abonnement. Trois hypothèses à consommation égale.',
    'sage',
    bars(
      [
        {
          label: 'Tarif de référence',
          value: householdElectricity.current / 100,
        },
        ...householdElectricity.alternatives.map((row, index) => ({
          label: electricityPolicies[index].label,
          value: row.amount / 100,
        })),
      ],
      'Part consommation en euros TTC',
    ),
  ],
  [
    'communes',
    '/communes/',
    'Présidentielle 2022',
    'Les résultats\npar commune',
    `${number(communes2022.count)} communes. Les résultats définitifs des deux tours.`,
    'sage',
    tiles(
      [
        ['Communes', communes2022.count],
        ['Tours', communes2022.rounds.length],
        ['Indicateurs Insee', communes2022.withContext],
        ['Recensement', 2023],
      ],
      'Ministère de l’Intérieur · Insee',
    ),
  ],
  [
    'numerique',
    '/numerique/',
    'Les programmes',
    'Propositions sur\nle numérique',
    'Liberté d’expression, services publics, données, formation et calcul.',
    'sage',
    bars(
      digitalTopics.map((topic) => ({
        label: topic.label,
        value: digitalRecordCount(topic),
      })),
      'Fiches recensées par sujet',
    ),
  ],
  [
    'liberte-expression',
    '/numerique/liberte-expression/',
    'Propositions sur le numérique',
    'Liberté\nd’expression',
    'DSA, modération, pluralisme et droit de publier.',
    'navy',
    bars(
      expressionTopic.groups.map((group) => ({
        label: group.label,
        value: digitalRecordCount(group),
      })),
      'Fiches recensées par sujet',
    ),
  ],
  [
    'numerique-droit',
    '/numerique/ce-qui-changerait/',
    'Ce qui changerait',
    'Le numérique et\nle droit en vigueur',
    'Chiffrement, vie privée et données publiques.',
    'navy',
    tiles(
      [
        ['Thèmes', digitalLaw.sections.length],
        ['Situations', digitalLaw.sections.flatMap((s) => s.cases).length],
        [
          'Textes de référence',
          new Set(
            digitalLaw.sections.flatMap((s) =>
              s.cases.flatMap((c) =>
                c.rules.flatMap((r) => r.refs.map((ref) => ref.sourceId)),
              ),
            ),
          ).size,
        ],
        [
          'Propositions',
          new Set(
            digitalLaw.sections.flatMap((s) =>
              s.cases.flatMap((c) =>
                c.changes.map((change) => change.versionId),
              ),
            ),
          ).size,
        ],
      ],
      'Comparatif juridique',
    ),
  ],
  [
    'comparatif-numerique',
    '/numerique/comparer/',
    'Les programmes',
    'Comparer le\nnumérique',
    'Cybersécurité, chiffrement et souveraineté.',
    'navy',
    bars(
      digitalComparison.axes.map((axis) => ({
        label: axis.title,
        value: new Set(
          axis.rows.flatMap((row) =>
            row.entries.map(({ versionId }) => versionId),
          ),
        ).size,
      })),
      'Fiches comparées par axe',
    ),
  ],
  [
    'economie',
    '/economie/',
    'Statistiques publiques',
    'Indicateurs\néconomiques',
    'France · Prix, emploi, activité et finances publiques.',
    'navy',
    bars(
      [
        ['Prix', 'prix'],
        ['Emploi', 'emploi'],
        ['Activité', 'activite'],
        ['Revenus', 'niveau-de-vie'],
        ['Finances publiques', 'finances'],
      ].map(([label, group]) => ({
        label,
        value: economy.filter((row) => row.group === group).length,
      })),
      'Séries Eurostat',
    ),
  ],
  [
    'declarations',
    '/economie/declarations/',
    'Statistiques publiques',
    'Déclarations et\nchiffres publics',
    'Les chiffres cités face aux publications officielles.',
    'sage',
    tiles([['Déclarations vérifiées', statements.length]], 'Insee · RTE'),
  ],
  [
    'accueil',
    '/',
    'Programmes et documents',
    'Présidentielle\n2027',
    'Comparez les propositions et retrouvez les votes et sondages.',
    'navy',
    {
      kind: 'home',
      rows: themeBars.slice(0, 5),
      total: current.length,
      candidates: candidates.length,
      themes: themes.length,
    },
  ],
  [
    'candidats',
    '/candidats/',
    'Les candidatures',
    'Candidats',
    'Candidats, programmes et sources.',
    'sage',
    {
      kind: 'people',
      names: candidates.slice(0, 9).map((c) => c.name),
      total: candidates.length,
    },
  ],
  [
    'mesures',
    '/mesures/',
    'Les programmes',
    'Mesures et\norientations',
    `${number(current.length)} fiches hors archives.`,
    'ivory',
    bars(themeBars.slice(0, 6)),
  ],
  [
    'engagements',
    '/engagements/',
    'Le corpus thématique',
    'Engagements',
    'Les propositions regroupées par thème.',
    'clay',
    bars(themeBars.slice(3, 9)),
  ],
  [
    'themes',
    '/themes/',
    'Les programmes',
    'Programmes\npar thème',
    `${themes.length} thèmes pour explorer les propositions.`,
    'sage',
    bars(themeBars.slice(0, 6)),
  ],
  [
    'comparer',
    '/comparer/',
    'Comparer les programmes',
    'Comparer les\npropositions',
    'Candidats, thèmes, mesures et sources.',
    'ivory',
    tiles(
      [
        ['Thèmes', themes.length],
        ['Candidats', candidates.length],
        ['Fiches actuelles', current.length],
        ['Archives 2022', measures.length - current.length],
      ],
      'Périmètre du corpus',
    ),
  ],
  [
    'questions',
    '/questions/',
    'Comparer les programmes',
    'Qui propose\nquoi ?',
    'Les réponses des candidats, leurs documents et les sujets encore à renseigner.',
    'sage',
    {
      kind: 'document',
      rows: [
        'Question précise',
        'Texte de campagne ou de parti',
        'Date du document',
        'Couverture des candidatures',
      ],
    },
  ],
  [
    'argent-des-campagnes',
    '/argent-des-campagnes/',
    'Publications officielles',
    'L’argent des\ncampagnes',
    'Comptes électoraux, décisions de la CNCCFP et déclarations auprès de la HATVP.',
    'ivory',
    {
      kind: 'document',
      rows: [
        'Financement électoral',
        'Dépôt des comptes',
        'Décisions de la Commission',
        'Déclarations des candidats',
      ],
    },
  ],
  [
    'divergences',
    '/divergences/',
    'Comparaisons des programmes',
    'Carte des\ndivergences',
    'Comparez les mesures, les montants et leurs conditions.',
    'clay',
    tiles(
      [
        [
          'Sujets documentés',
          curatedComparisons.length + quantitativeComparisons.length,
        ],
        ['Comparaisons par mesure', curatedComparisons.length],
        ['Axes chiffrés', quantitativeComparisons.length],
        [
          'Thèmes',
          new Set(
            [...curatedComparisons, ...quantitativeComparisons].map(
              (row) => row.theme,
            ),
          ).size,
        ],
      ],
      'Comparaisons du corpus',
    ),
  ],
  [
    'evolution',
    '/evolution/',
    'Documents datés',
    'Évolution des\npropositions',
    `${evolution.tracks.length} dossiers · ${evolution.states.length} états documentés.`,
    'navy',
    {
      kind: 'timeline',
      label: 'SMIC mensuel net · programmes soutenus par J.-L. Mélenchon',
      rows: smic.map((s) => ({
        value: number(s.value) + ' €',
        label: s.date.kind === 'consultation' ? 'Campagne 2027' : s.date.value,
        detail:
          s.date.value === '2024'
            ? 'Programme collectif NFP'
            : 'Programme présidentiel',
      })),
    },
  ],
  [
    'votes',
    '/votes/',
    'Programmes et Parlement',
    'Propositions et\nvotes passés',
    `${votes.cases.length} dossiers · listes nominatives officielles.`,
    'navy',
    { kind: 'vote', ballot: votes.ballots.find((b) => b.id === 'an15-169') },
  ],
  [
    'financements',
    '/financements/',
    'Financements annoncés',
    'Carte des\nfinancements',
    `${finance.maps.length} cartes · montants et affectations sourcés.`,
    'sage',
    { kind: 'finance', total: programme.euros, rows: programme.allocation },
  ],
  [
    'breves',
    '/breves/',
    'Rédaction Polradar',
    'Brèves de\ncampagne',
    'Les annonces, les programmes et les décisions de campagne.',
    'navy',
    {
      kind: 'document',
      rows: ['Candidatures', 'Programmes', 'Décisions des partis'],
    },
  ],
  [
    'consultations',
    '/consultations/',
    'Présidentielle 2027',
    'Réponses aux\norganisations',
    'Les propositions des candidats face aux politiques déjà prévues.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Règle ou objectif public',
        'Réponse de campagne',
        'Ce qui changerait',
      ],
    },
  ],
  [
    'consultations-en',
    '/en/consultations/',
    'French presidential election',
    'Replies to\norganisations',
    'Campaign responses compared with existing rules and plans.',
    'navy',
    {
      kind: 'document',
      rows: ['Existing policy', 'Campaign reply', 'What would change'],
    },
  ],
  [
    'debats',
    '/debats/',
    'Présidentielle 2027',
    'Débats et\nentretiens',
    'Les interventions de campagne reliées aux passages d’origine.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Auteur et date',
        'Proposition ou orientation',
        'Passage dans la source',
      ],
    },
  ],
  [
    'campagne',
    '/campagne/',
    'La campagne présidentielle',
    'Chronologie\nde la campagne',
    `${events.length} événements datés dans le corpus.`,
    'ivory',
    {
      kind: 'timeline',
      label: 'Événements et publications documentés',
      rows: [...events]
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-3)
        .map((e) => ({
          value: e.date.split('-').reverse().join('.'),
          label: e.title,
          detail:
            {
              evenement: 'Événement',
              publication: 'Publication',
              mise_a_jour: 'Mise à jour',
            }[e.dateKind] || 'Date documentée',
        })),
    },
  ],
  [
    'sondages',
    '/sondages/',
    'Intentions de vote',
    'Sondages',
    'Scénarios, terrains et notices officielles.',
    'sage',
    bars(instituts, 'scénarios documentés par institut'),
  ],
  [
    'marches-predictifs',
    '/marches-predictifs/',
    'Relevés des plateformes',
    'Marchés\nprédictifs',
    'Polymarket et Kalshi, relevés séparés.',
    'navy',
    bars(
      markets.providers.map((p) => ({
        label: p.id === 'kalshi' ? 'Kalshi' : 'Polymarket',
        value: p.contracts.length,
      })),
      'contrats recensés · pas des intentions de vote',
    ),
  ],
  [
    'temps-de-parole',
    '/temps-de-parole/',
    'Relevés Arcom',
    'Temps de\nparole',
    'Télévision et radio · juillet à septembre 2026.',
    'ivory',
    tiles(
      [
        ['Mois', airtime.months.length],
        [
          'Médias',
          new Set(airtime.months.flatMap((m) => m.services.map((s) => s.name)))
            .size,
        ],
      ],
      'Données publiées par l’Arcom',
    ),
  ],
  [
    'budget-programmes',
    '/budget-programmes/',
    'Chiffrages des programmes',
    'Budgets\nannoncés',
    'Périodes, hypothèses et sources.',
    'clay',
    bars(
      counts(
        budgets.profiles.flatMap((p) => p.entries),
        'period',
      ).map((r) => ({
        ...r,
        label:
          {
            annuel: 'Annuels',
            pluriannuel: 'Pluriannuels',
            'non-precise': 'Période non précisée',
            ponctuel: 'Ponctuels',
            horizon: 'Objectifs à terme',
          }[r.label] || r.label,
      })),
      'montants recensés · sans addition des périodes',
    ),
  ],
  [
    'agenda',
    '/agenda/',
    'Rendez-vous de campagne',
    'Agenda\nde campagne',
    `${agenda.events.length} rendez-vous · ${communeIds.size} communes.`,
    'sage',
    { kind: 'map', ...chartMap },
  ],
  [
    'mises-a-jour',
    '/mises-a-jour/',
    'Données publiques',
    'Mises à jour\nautomatiques',
    'Contrôles quotidiens, changements et incidents.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Contrôles de collecte',
        'Modifications publiées',
        'Documents à relire',
        'Sources indisponibles',
      ],
    },
  ],
  [
    'veille',
    '/veille/',
    'Sources et documents',
    'Veille des\nprogrammes',
    'Une collecte quotidienne, relue avant publication.',
    'navy',
    bars(
      [
        {
          label: 'Accessibles',
          value: watch.filter((r) => r.status === 'accessible').length,
        },
        {
          label: 'À examiner',
          value: watch.filter((r) => r.status === 'modifie').length,
        },
        {
          label: 'Accès en échec',
          value: watch.filter((r) =>
            ['bloque', 'indisponible'].includes(r.status),
          ).length,
        },
      ],
      watch.length + ' sources contrôlées',
    ),
  ],
  [
    'historique',
    '/historique/',
    'Révisions éditoriales',
    'Historique\ndes fiches',
    'Les versions du contenu Polradar.',
    'ivory',
    bars(
      counts(versions, 'kind').map((r) => ({
        ...r,
        label:
          {
            import: 'Premières fiches',
            enrichissement: 'Enrichissements',
            correction: 'Corrections',
            evolution: 'Évolutions signalées',
          }[r.label] || r.label,
      })),
      'versions éditoriales · pas des changements de programme',
    ),
  ],
  [
    'suivi',
    '/suivi/',
    'Votre sélection locale',
    'Mon suivi',
    'Choisir ses candidats et ses thèmes.',
    'sage',
    tiles(
      [
        ['Candidats', candidates.length],
        ['Thèmes', themes.length],
      ],
      'Préférences conservées dans votre navigateur',
    ),
  ],
  [
    'dossiers',
    '/dossiers/',
    'Dossiers thématiques',
    'Les dossiers\nPolradar',
    'Programmes, chiffrages et méthode.',
    'clay',
    tiles(
      functions.map(([, label, n]) => [label, n]),
      'Explorer le corpus',
    ),
  ],
  [
    'sources',
    '/sources/',
    'Documents de référence',
    'Catalogue\ndes sources',
    'Retrouver les documents cités.',
    'sage',
    bars(
      counts(sources, 'kind').map((r) => ({
        ...r,
        label:
          {
            campagne: 'Campagnes',
            parti: 'Partis',
            institution: 'Institutions',
            presse: 'Presse',
            archive: 'Archives',
          }[r.label] || r.label,
      })),
      'sources référencées',
    ),
  ],
  [
    'methode',
    '/methode/',
    'Méthode éditoriale',
    'Comment lire\nPolradar',
    'Attributions, dates, périmètres et archives.',
    'ivory',
    {
      kind: 'document',
      rows: [
        'Identifier la proposition',
        'Lire le document officiel',
        'Distinguer les dates',
        'Conserver les versions',
      ],
    },
  ],
  [
    'reperes',
    '/reperes/',
    'L’élection présidentielle',
    'Calendrier\nélectoral',
    'Candidatures, scrutin et règles électorales.',
    'clay',
    {
      kind: 'document',
      rows: [
        'Candidatures',
        'Parrainages',
        'Deux tours de scrutin',
        'Résultats officiels',
      ],
    },
  ],
  [
    'finances-publiques',
    '/economie/finances-publiques/',
    'Contexte des programmes',
    'Repères\néconomiques',
    'Les données publiques et leurs sources.',
    'sage',
    {
      kind: 'document',
      rows: [
        'Unités et périodes',
        'Sources institutionnelles',
        'Montants datés',
        'Contexte des propositions',
      ],
    },
  ],
  [
    'simulateur-budgetaire',
    '/economie/simulateur-budgetaire/',
    'Finances publiques',
    'Simulateur\nbudgétaire',
    'Mesurer l’effet d’une variation des recettes et des dépenses.',
    'sage',
    bars(
      [
        { label: 'Dépenses', value: publicAccounts.values.spending },
        { label: 'Recettes', value: publicAccounts.values.revenue },
      ],
      `Insee · ${publicAccounts.year} · % du PIB`,
    ),
  ],
  [
    'recherche',
    '/recherche/',
    'Explorer le corpus',
    'Rechercher\nune proposition',
    'Candidats, thèmes et textes documentés.',
    'ivory',
    bars(themeBars.slice(-6)),
  ],
  [
    'demander',
    '/demander/',
    'Explorer le corpus',
    'Demander\nà Polradar',
    'Les propositions, les scrutins et les chiffres publics à la source.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Poser une question',
        'Lire les résultats documentés',
        'Consulter les passages sources',
      ],
    },
  ],
  [
    'mcp',
    '/mcp/',
    'Accès aux données',
    'Serveur MCP\nde Polradar',
    'Les propositions et leurs sources en lecture seule.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Rechercher une proposition',
        'Lire les sources',
        'Consulter les candidatures',
        'Compter les contenus',
      ],
    },
  ],
  [
    'api',
    '/api/',
    'Données ouvertes',
    'API publique\nde Polradar',
    'Propositions, candidatures et relevés de campagne en JSON.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Recherche de mesures',
        'Documents et références',
        'Séries économiques',
        'Exports JSON',
      ],
    },
  ],
  [
    'guide-mcp',
    '/mcp/documentation/',
    'Consultation agentique',
    'Consulter\nle corpus',
    'Retrouver l’auteur, le document et le passage cité.',
    'sage',
    {
      kind: 'document',
      rows: [
        'Chercher une proposition',
        'Lire la fiche',
        'Identifier l’auteur',
        'Citer le document',
      ],
    },
  ],
  [
    'mcp-statistiques',
    '/mcp/statistiques/',
    'Données publiques',
    'Activité du\nserveur MCP',
    'Les appels par jour et par outil sur 30 jours.',
    'sage',
    {
      kind: 'document',
      rows: [
        'Appels quotidiens',
        'Réponses avec résultat',
        'Recherches sans résultat',
        'Erreurs des outils',
      ],
    },
  ],
  [
    'statistiques',
    '/statistiques/',
    'Données',
    'Le corpus\nen chiffres',
    'Propositions, orientations et archives.',
    'navy',
    bars(themeBars.slice(0, 6)),
  ],
  [
    'studio',
    '/studio/',
    'Graphiques à publier',
    'Studio\ngraphique',
    'Une édition datée ou actualisée pour vos publications.',
    'navy',
    tiles(
      [
        ['Scénarios de sondage', polls.length],
        ['Votes illustrés', votes.ballots.length],
        ['Séries Eurostat', read('economy-series').length],
        ['Générations', read('retirement-comparison').cohorts.length],
      ],
      'Graphiques disponibles',
    ),
  ],
  [
    'presse',
    '/presse/',
    'Présidentielle française 2027',
    'Espace presse\net partenariats',
    'Le médiakit, les graphiques et les données pour les rédactions.',
    'navy',
    tiles(
      [
        [
          'Propositions',
          measures.filter((m) => m.scope === 'campagne' || m.scope === 'parti')
            .length,
        ],
        ['Références', sources.length],
        ['Thèmes', themes.length],
        ['Dossiers de vote', votes.cases.length],
      ],
      'Le corpus Polradar',
    ),
  ],
  [
    'rubriques',
    '/rubriques/',
    'Présidentielle 2027',
    'Toutes les\nrubriques',
    'Candidats, outils de comparaison et données publiques.',
    'ivory',
    {
      kind: 'document',
      rows: [
        'Programmes et candidatures',
        'Campagne et sondages',
        'Données et outils',
      ],
    },
  ],
  [
    'licences',
    '/licences/',
    'Réutilisation',
    'Code et base\nde données',
    'Les licences du code, de la base et des documents cités.',
    'ivory',
    {
      kind: 'document',
      rows: [
        'Code original · AGPLv3',
        'Base originale · ODbL 1.0',
        'Crédits des producteurs',
      ],
    },
  ],
  [
    'donnees',
    '/donnees/',
    'Données ouvertes',
    'Télécharger\nles données',
    'Éditions identifiées, provenance et conditions de reprise.',
    'navy',
    {
      kind: 'document',
      rows: [
        'Catalogue des jeux',
        'Archive de chaque édition',
        'Formats et sources',
      ],
    },
  ],
  [
    'documents',
    '/documents/',
    'Corpus de campagne',
    'Documents\nofficiels',
    'Retrouver la pièce originale et les passages documentés.',
    'ivory',
    {
      kind: 'document',
      rows: ['Auteur et date', 'Pièce d’origine', 'Passages référencés'],
    },
  ],
  [
    'transparence',
    '/transparence/',
    'Le projet',
    'À propos\nde Polradar',
    'Un site indépendant consacré à la présidentielle.',
    'navy',
    tiles(
      [
        ['Candidatures', candidates.length],
        ['Thèmes', themes.length],
        ['Fiches actuelles', current.length],
        ['Dossiers de vote', votes.cases.length],
      ],
      'Le corpus Polradar',
    ),
  ],
  [
    'mentions',
    '/mentions/',
    'Informations du site',
    'Mentions et\nconfidentialité',
    'Édition, données et hébergement.',
    'ivory',
    {
      kind: 'document',
      rows: [
        'Édition du site',
        'Données personnelles',
        'Hébergement',
        'Licence du projet',
      ],
    },
  ],
  [
    'credits-photos',
    '/credits-photos/',
    'Photographies',
    'Crédits\nphotographiques',
    'Auteurs, licences et conditions de réutilisation.',
    'clay',
    {
      kind: 'document',
      rows: [
        'Auteur identifié',
        'Source du fichier',
        'Licence vérifiée',
        'Conditions de réutilisation',
      ],
    },
  ],
];
const candidateImages = people.map((candidate) => {
  const photo = portraitForShare(portraitById.get(candidate.id));
  return [
    'candidat-' + candidate.id,
    '/candidats/' + candidate.id + '/',
    'Candidature',
    candidate.name,
    candidate.party || 'Présidentielle 2027',
    'navy',
    { kind: 'portrait', photo },
  ];
});
const economyImages = economy.map((indicator) => {
  const observations = seriesById.get(indicator.id)?.slice(-24) ?? [];
  const latest = observations.findLast(([, value]) => value !== null);
  return [
    'economie-' + indicator.id,
    '/economie/' + indicator.id + '/',
    'Économie',
    indicator.title,
    indicator.description,
    'navy',
    {
      kind: 'series',
      observations,
      latest,
      period: latest ? labelPeriod(latest[0]) : '',
      unit: indicator.unit,
      basis: economyUnitLabel(indicator).slice(indicator.unit.length).trim(),
    },
  ];
});
const atlasMap = read('territoires/departements').map(({ path }) => path);
const atlasImages = [...defs, ...candidateImages, ...economyImages].map(
  ([id, path, kicker, title, description, palette, graphic]) => {
    const editorial =
      path.startsWith('/dossiers/') || path.startsWith('/breves/');
    const spec = {
      id,
      path,
      kicker,
      title,
      description,
      palette,
      graphic:
        id === 'territoires' || id === 'communes'
          ? { kind: 'departments', paths: atlasMap }
          : graphic,
      design: editorial ? 'editorial' : 'atlas',
    };
    return {
      ...spec,
      file: `${id}.png`,
      url: `/og/${id}.png${version}`,
      alt:
        id === 'mesures'
          ? 'Mesures et orientations. Répartition des fiches par thème dans le corpus Polradar.'
          : `Polradar · ${title.replaceAll('\n', ' ')}. ${description}`,
    };
  },
);

export const sectionCards = Object.entries(read('section-cards')).map(
  ([path, { art, title }]) => {
    const existing = atlasImages.find((card) => card.path === path);
    const id =
      existing?.id ?? 'section-' + path.slice(1, -1).replaceAll('/', '-');
    if (!/^[a-z0-9-]+$/.test(id) || typeof title !== 'string' || !title.trim())
      throw Error('Rubrique OG invalide');
    return {
      ...existing,
      id,
      path,
      title,
      src: artworkPath(art),
      file: id + '.png',
      url: '/og/' + id + '.png' + version,
      alt: 'Polradar · ' + title,
    };
  },
);
export const socialImages = atlasImages.filter(
  (card) => !sectionCards.some((section) => section.path === card.path),
);
const socialBySpecificity = [...sectionCards, ...socialImages].sort(
  (first, second) => second.path.length - first.path.length,
);
/**
 * @param {string} pathname
 * @param {string | null} [title] A null title marks an unpublished page.
 */
export function socialImageFor(pathname, title = '') {
  const path = pathname.endsWith('/') ? pathname : pathname + '/';
  const brief = englishBriefImage(path) ?? briefIllustrationFor(path);
  if (brief) return { ...brief, url: brief.url + version };
  const match = /^\/(dossiers|en\/explainers)\/([a-z0-9-]+)\/$/.exec(path);
  // A stale translation keeps a noindex page but has no published artwork.
  if (match && title !== null && articleIllustration(match[2])) {
    const folder = match[1] === 'dossiers' ? 'dossiers' : 'explainers';
    return {
      path,
      url: '/partage/' + folder + '/' + match[2] + '.png' + version,
      alt: 'Polradar · ' + title,
    };
  }
  const image = socialBySpecificity.find((image) =>
    path.startsWith(image.path),
  );
  if (!image) throw Error('Image de partage par défaut absente');
  return image;
}
