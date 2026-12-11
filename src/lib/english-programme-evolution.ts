import { createHash } from 'node:crypto';
import copy from '../data/english-programme-evolution.json';
import canonical from '../data/proposal-evolution.json';
import { candidateById } from './data';
import { englishDocumentDate, englishScope } from './english';
import { proposalTracks, evolution } from './proposal-data';
import { programmeEdition } from './english-programme-editions';

export const englishProgrammeEvolutionPath = '/en/evolution/programme/';

const rawStates = new Map(canonical.states.map((state) => [state.id, state]));
const rawTracks = new Map(canonical.tracks.map((track) => [track.id, track]));
const trackCopy = new Map(Object.entries(copy.tracks));
const stateCopy = new Map(Object.entries(copy.states));
const hash = (raw: unknown) =>
  createHash('sha256').update(JSON.stringify(raw)).digest('hex');

const editions: Record<string, string> = {
  'Présidentielle 2022': '2022 presidential election',
  'Programme collectif du NFP, législatives 2024':
    'New Popular Front joint platform, 2024 legislative elections',
  'Présidentielle 2027': '2027 presidential election',
  'Annonce du 23 avril reprise par Nouvelle Énergie':
    '23 April announcement shared by Nouvelle Énergie',
  'Présentation au Crayon': 'Presentation on Le Crayon',
  'Assises de l’AFER': 'AFER conference',
  'Page de programme mise à jour le 18 novembre':
    'Programme page updated on 18 November',
  'Profession de foi 2022': 'Official 2022 campaign statement',
  'Discours du 26 septembre 2026': 'Speech on 26 September 2026',
  'Dépliant daté du 3 novembre 2026': 'Leaflet dated 3 November 2026',
  'Discours publié le 2 juin 2026': 'Speech published on 2 June 2026',
  'Projet économique de Debout la France':
    'Debout la France’s economic programme',
  'Européennes 2024 · liste PS et Place publique':
    '2024 European elections · Socialist Party and Place publique list',
  'Présidentielle 2027 · livret écologique':
    '2027 presidential election · environmental policy booklet',
  'Budget 2026 · dépôt de Marine Le Pen':
    '2026 budget · measure tabled by Marine Le Pen',
  'Budget 2027 · dépôt de Marine Le Pen':
    '2027 budget · measure tabled by Marine Le Pen',
  'Premières mesures de campagne': 'Initial campaign proposals',
  'Intervention sur la conférence sociale':
    'Statement on the social policy conference',
  'Discours de Marseille': 'Speech in Marseille',
  'Législatives 2024 · accord du Nouveau Front populaire':
    '2024 legislative elections · New Popular Front agreement',
  'Cahier logement de François Ruffin': 'François Ruffin’s housing booklet',
  'L’Avenir en commun 2027': 'L’Avenir en commun · 2027 programme',
  'Projet de candidature 2022 · Espoir RIC':
    'Plan for a 2022 candidacy · Espoir RIC',
  'Présidentielle 2027 · Solution démocratique':
    '2027 presidential election · Solution démocratique',
  'Proposition de loi n° 1473, article unique': 'Bill No. 1473, sole article',
  'Amendement II-CF681 au budget pour 2027':
    'Amendment II-CF681 to the 2027 budget',
  'Profession de foi de Nathalie Arthaud':
    'Nathalie Arthaud’s official campaign statement',
  'Dépliant de Lutte ouvrière': 'Lutte ouvrière leaflet',
  'Profession de foi de Fabien Roussel':
    'Fabien Roussel’s official campaign statement',
  'Profession de foi de Nicolas Dupont-Aignan':
    'Nicolas Dupont-Aignan’s official campaign statement',
  'Présentation des premières mesures': 'Presentation of the initial proposals',
  'Propositions du site de campagne': 'Proposals on the campaign website',
  'Européennes · programme PS–Place publique':
    'European elections · Socialist Party and Place publique platform',
  'Livret écologique de Glucksmann et Jadot':
    'Glucksmann and Jadot’s environmental policy booklet',
  'Tract signé par Florian Philippot': 'Leaflet signed by Florian Philippot',
  'Grandes orientations des Patriotes': 'Les Patriotes’ main policy proposals',
};

const populations: Record<string, string> = {
  'Salariés au SMIC': 'Minimum-wage employees',
  'De 18 ans à la retraite, selon le programme abrégé':
    'People from age 18 to retirement, as stated in the abridged platform',
  'Chaque personne ; montant cité pour une personne seule':
    'Everyone, with the amount quoted for one person',
  'Train de vie de l’État ; période non précisée dans cette reprise':
    'Government running costs, with no timeframe given in this account',
  'Dépense publique ; montant annuel en rythme de croisière':
    'Public spending, annual figure once fully implemented',
  'Âge légal général ; départs anticipés maintenus':
    'General statutory retirement age, with early retirement retained',
  'Salaires, pensions et allocations chômage ou handicap':
    'Wages, pensions, unemployment benefits and disability benefits',
  'Salariés rémunérés au SMIC': 'Minimum-wage employees',
  'Âge de départ à la retraite cible': 'Target retirement age',
  'Héritiers de la résidence principale': 'Heirs to the main home',
  'Retraités et fonctionnaires': 'Pensioners and civil servants',
  'Entreprises réinvestissant en France': 'Businesses reinvesting in France',
  'Part de la consommation finale en 2040':
    'Share of final consumption in 2040',
  'Capacités installées en France': 'Installed capacity in France',
  'Aviation dans l’Union européenne': 'Aviation in the European Union',
  'Carburant des vols intérieurs': 'Domestic aviation fuel',
  'Multinationales et profiteurs de guerre':
    'Multinational companies and war profiteers',
  'Compagnies pétrolières et gazières': 'Oil and gas companies',
  'TVA proposée sur les énergies': 'Proposed VAT on energy',
  'Logements sociaux': 'Social housing',
  'Logements, catégorie non précisée': 'Homes, with no type specified',
  'Logements publics': 'Public housing',
  'Barème de l’impôt sur le revenu': 'Income tax bands',
  'Assurés ayant quarante annuités': 'People with forty qualifying years',
  'Signatures en dix-huit mois': 'Signatures within eighteen months',
  'Consommateurs d’énergie': 'Energy consumers',
  'Personnes étrangères en situation irrégulière éligibles à l’AME':
    'Undocumented migrants eligible for state medical aid (AME)',
  'Travailleurs en emploi et personnes au chômage':
    'People in work and those who are unemployed',
  'Travailleurs, entreprises et détenteurs des comptes visés':
    'Workers, businesses and holders of the accounts covered',
  'Femmes et hommes salariés': 'Women and men in paid employment',
  'Entreprises fournissant des biens aux acheteurs publics':
    'Businesses supplying goods to public buyers',
  'Travailleurs salariés': 'Employees',
  'Salariés des entreprises et secteurs concernés':
    'Employees in the businesses and sectors concerned',
  'Usagers des transports collectifs et, dans le livret de 2026, jeunes de moins de 25 ans':
    'Public transport users and, in the 2026 booklet, people under 25',
  'France en tant qu’État membre de l’Union européenne':
    'France as a European Union member state',
};

export const englishProgrammeTracks = proposalTracks.map((track) => {
  const raw = rawTracks.get(track.id);
  const local = trackCopy.get(track.id);
  const translated =
    local?.[0] === hash([raw, track.stateIds.map((id) => rawStates.get(id))]);
  return {
    id: track.id,
    kind: track.kind,
    theme: track.theme,
    candidate: track.candidate,
    name: candidateById(track.candidate).name,
    title: translated ? local[1] : track.title,
    note: translated ? local[2] : track.note,
    language: translated ? 'en' : 'fr',
    url: englishProgrammeEvolutionPath + '#' + track.id,
    originalUrl: '/evolution/#dossier=' + track.id,
    measureIds: track.measureIds,
    states: track.states.map((state) => {
      const original = rawStates.get(state.id);
      const local = stateCopy.get(state.id);
      const translated = original && local?.[0] === hash(original);
      const match = evolution.versionDocuments.find(
        (link) => link.stateId === state.id,
      );
      return {
        ...state,
        date: englishDocumentDate(state.date),
        editionCopy: Object.hasOwn(editions, state.edition)
          ? { text: editions[state.edition], lang: 'en' as const }
          : programmeEdition(state.edition, 'en'),
        populationCopy: populations[state.population] ?? state.population,
        scopeLabel: englishScope[state.scope],
        statement: translated ? local[1] : state.statement,
        language: translated ? 'en' : 'fr',
        versionId: match?.versionId ?? null,
      };
    }),
  };
});
