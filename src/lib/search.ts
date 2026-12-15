import { consultationData } from './consultation-data';
import { attributionLabel } from './attribution.mjs';
import { getCollection } from 'astro:content';
import { candidates, themes, measures, sources, polls, events } from './data';
import {
  ballotThemes,
  contextualBallotPath,
  independentGroups,
  voteCases,
} from './votes-data';
import { chambers, positionLabel, voteCasePath } from './legislative-votes.mjs';
import { proposalTracks } from './proposal-data';
import { agenda } from './visual-data';
import { economy, statements } from './economy-data';
import { candidateById, formatDate, themeById } from './data';
import { campaignBriefs } from './briefs';
import { questions } from './questions';
import { measureSearchText, pollReferenceDate } from './features.mjs';
import retirement from '../data/retirement-comparison.json';
import { formatAge, retirementUrl } from './retirement-comparison.mjs';
import { everydayTools } from './everyday-tools.mjs';
import { englishSimulatorTools } from './english-simulators.mjs';
import { specialStudies } from './poll-catalogue-data';
import { measureDiscovery } from './measure-discovery';
import {
  municipalPatrimoineUrl,
  patrimoine,
  patrimoineProfiles,
  patrimoineUrl,
} from './patrimoine.mjs';
export interface SearchEntry {
  id: string;
  type: string;
  title: string;
  text: string;
  summary?: string;
  url: string;
  candidate: string;
  withdrawnOn?: string;
  birthFrom?: string;
  birthUntil?: string;
  candidates?: string[];
  author?: string;
  theme: string;
  themes?: string[];
  year: string;
  scope: string;
  date: string;
}
const englishToolSearchTerms = new Map(
  englishSimulatorTools.map(({ presentation, searches }) => [
    presentation.id,
    [presentation.title, ...searches].join('. '),
  ]),
);
function simulatorSearchText(id: string, text: string) {
  const terms = englishToolSearchTerms.get(id);
  return terms ? `${text} Recherche en anglais : ${terms}.` : text;
}

const readerEntries = [
  [
    'repere',
    '/patrimoine/',
    'Patrimoine déclaré des candidats',
    'Déclarations de situation patrimoniale de la HATVP. Présidentielles de 2017 et 2022, autres mandats et règles des élections municipales.',
  ],
  [
    'repere',
    '/numerique/candidats/',
    'Le numérique par candidat',
    'Fiches numériques et documents examinés pour chaque candidature.',
  ],
  [
    'repere',
    '/numerique/liberte-expression/',
    'Liberté d’expression',
    'Propositions sur le DSA, la modération des plateformes, la liberté de la presse, le pluralisme et l’Arcom.',
  ],
  [
    'simulateur',
    '/economie/simulateur-budgetaire/',
    'Simulateur des finances publiques',
    'Calculer l’effet de variations des recettes et dépenses sur le solde public. Comptes de l’Insee et montants des programmes.',
  ],
  [
    'simulateur',
    '/economie/scenarios/dette/',
    'Trajectoires de dette publique',
    'Comparer sur dix ans le ratio dette sur PIB selon la croissance nominale, le coût moyen des intérêts et le solde primaire.',
  ],
  [
    'simulateur',
    '/economie/scenarios/impot-revenu/',
    'Impôt sur le revenu et indexation du barème',
    'Comparer le barème voté, le gel des seuils et une indexation de 2 % à revenu imposable identique.',
  ],
  [
    'simulateur',
    '/economie/scenarios/csg/',
    'Comparer les baisses de CSG sur les salaires',
    'Mesurer le gain sur la paie et le revenu imposable pour deux mesures à salaire brut identique.',
  ],
  [
    'repere',
    '/debats/',
    'Débats et entretiens',
    'Observatoire des déclarations publiques, débats de campagne, auteurs et passages dans les sources originales.',
  ],
  [
    'repere',
    '/reperes/#parrainages',
    'Parrainages officiels',
    'Soutiens d’élus, promesses de parrainage et présentations publiées par le Conseil constitutionnel.',
  ],
  [
    'territoire',
    '/territoires/',
    'Les chiffres de ma commune',
    'Données locales par commune et département. Revenu médian, taux de pauvreté et de chômage, prix immobiliers au m², finances communales et dette par habitant. Accès aux médecins, logement social et résultats électoraux.',
  ],
  [
    'territoire',
    '/communes/',
    'Résultats par commune',
    'Résultats électoraux du premier et du second tour de la présidentielle de 2022, inscrits, participation et abstention.',
  ],
  [
    'repere',
    '/reperes/',
    'Calendrier électoral',
    'Date des élections, premier tour, second tour, candidats et validation par le Conseil constitutionnel.',
  ],
  [
    'repere',
    '/reperes/#voter',
    'Préparer mon vote',
    'Inscription sur les listes électorales, bureau de vote, vote par procuration et pièces à présenter.',
  ],
  [
    'repere',
    '/reperes/#candidatures',
    'Comment une candidature devient-elle officielle ?',
    'Déclaration, investiture, primaire et liste du Conseil constitutionnel.',
  ],
  [
    'droit',
    '/numerique/ce-qui-changerait/',
    'Chiffrement et données personnelles',
    'Droit en vigueur, secret des communications, messageries chiffrées, RGPD et conservation des données.',
  ],
  [
    'droit',
    '/numerique/ce-qui-changerait/cybersecurite/',
    'Cybersécurité et droit en vigueur',
    'Sécurité des systèmes d’information, directive NIS 2, ANSSI et infrastructures critiques.',
  ],
  [
    'droit',
    '/numerique/ce-qui-changerait/souverainete/',
    'Souveraineté numérique et droit en vigueur',
    'Cloud, données et commande publique, hébergement et dépendances numériques.',
  ],
] as const;
function readerEntryId(url: string) {
  return 'outil' + url.replace(/[^a-z0-9]+/gi, '-').replace(/-$/, '');
}

// Give every complete year in an interval its own place in the heading.
function birthYears(from: string, until: string) {
  const month = new Intl.DateTimeFormat('fr-FR', {
    month: 'long',
    timeZone: 'UTC',
  });
  const first = new Date(from + '-01');
  const end = new Date(until + '-01');
  end.setUTCDate(0);
  const years = [];
  for (
    let year = first.getUTCFullYear();
    year <= end.getUTCFullYear();
    year++
  ) {
    const start = year === first.getUTCFullYear() ? first.getUTCMonth() : 0;
    const stop = year === end.getUTCFullYear() ? end.getUTCMonth() : 11;
    const name = (m: number) => month.format(new Date(Date.UTC(year, m)));
    if (start === 0 && stop === 11) years.push(`en ${year}`);
    else if (start === stop) years.push(`en ${name(start)} ${year}`);
    else {
      const prefix = /^[ao]/.test(name(start)) ? 'd’' : 'de ';
      years.push(`${prefix}${name(start)} à ${name(stop)} ${year}`);
    }
  }
  return new Intl.ListFormat('fr-FR', { type: 'disjunction' }).format(years);
}

// The last cohort already has the overview URL. Keep its catalogue ID.
function retirementEntries(): SearchEntry[] {
  const starts = formatDate(retirement.effectiveFrom).replace(/^1 /, '1er ');
  return retirement.cohorts.map((cohort, index) => {
    const url = retirementUrl(cohort.id);
    const birthUntil = retirement.cohorts[index + 1]?.birthFrom;
    const summary = `${birthUntil ? '' : 'Naissance en ' + cohort.label + '. '}Régime général, pensions prenant effet à partir du ${starts}. Âge légal de ${formatAge(cohort.ageMonths)}, ${cohort.quarters} trimestres pour le taux plein avant ${formatAge(retirement.automaticAgeMonths)}. Hors départs anticipés et régimes particuliers.`;
    return {
      id: readerEntryId(url),
      type: 'droit',
      title: birthUntil
        ? `Retraite des personnes nées ${birthYears(cohort.birthFrom, birthUntil)}`
        : 'Retraites et droit en vigueur',
      url,
      text: birthUntil
        ? summary
        : 'Âge légal de départ selon la génération, seuil de 64 ans pour les générations concernées, durée de cotisation, annuités, ouverture des droits et annulation de la décote à l’âge du taux plein.',
      ...(birthUntil ? {} : { summary }),
      birthFrom: cohort.birthFrom,
      birthUntil,
      theme: 'retraites',
      candidate: '',
      scope: '',
      year: '',
      date: '',
    };
  });
}
const publicationYear = (s: (typeof sources)[number]) =>
  s.published?.slice(0, 4) ?? s.publishedYear ?? '';
let builtIndex: Promise<SearchEntry[]> | undefined;
export function searchEntries(): Promise<SearchEntry[]> {
  if (import.meta.env.DEV) return buildSearchIndex();
  return (builtIndex ??= buildSearchIndex());
}
async function buildSearchIndex(): Promise<SearchEntry[]> {
  const articles = await getCollection('articles', ({ data }) => !data.draft);
  const withProgramme = new Set(
    measures
      .filter(({ scope }) => scope === 'campagne')
      .map(({ candidate }) => candidate),
  );
  const sourceYears = new Map(
    sources.map((source) => [source.id, publicationYear(source)]),
  );
  const sourceYear = (ids: string[]) => {
    const years = [
      ...new Set(ids.map((id) => sourceYears.get(id) ?? '').filter(Boolean)),
    ];
    return years.length === 1 ? years[0] : '';
  };
  const sourceFacets = new Map<
    string,
    { candidates: Set<string>; themes: Set<string> }
  >();
  const measureEntries = measures.map((measure): SearchEntry => {
    const candidate = candidateById(measure.candidate);
    const { themes: secondaryThemes, terms } = measureDiscovery(measure);
    const sourceIds = measure.sourceRefs.map(({ sourceId }) => sourceId);
    for (const id of sourceIds) {
      let facets = sourceFacets.get(id);
      if (!facets) {
        facets = { candidates: new Set(), themes: new Set() };
        sourceFacets.set(id, facets);
      }
      facets.candidates.add(measure.candidate);
      facets.themes.add(measure.theme);
      for (const theme of secondaryThemes) facets.themes.add(theme);
    }
    return {
      id: `mesure-${measure.id}`,
      type: 'mesure',
      title: measure.title,
      summary: measure.description,
      text: [
        measureSearchText(
          measure,
          candidate.name,
          themeById(measure.theme).label,
        ),
        candidate.party,
        ...terms,
      ].join(' '),
      url: `/mesures/${measure.id}/`,
      candidate: measure.candidate,
      author: attributionLabel(measure, candidate.name),
      theme: measure.theme,
      ...(secondaryThemes.length ? { themes: secondaryThemes } : {}),
      year: sourceYear(sourceIds),
      scope: measure.scope,
      date: measure.checked,
    };
  });
  return [
    ...themes.map((theme) => ({
      id: `theme-${theme.id}`,
      type: 'theme',
      title: theme.label,
      text: `${theme.short} ${theme.note}`,
      url: `/themes/${theme.id}/`,
      candidate: '',
      theme: theme.id,
      year: '',
      scope: '',
      date: '',
    })),
    ...measureEntries,
    ...questions.map((q) => ({
      id: 'question-' + q.id,
      type: 'question',
      title: q.title,
      text: q.terms,
      url: q.href,
      candidate: '',
      candidates: q.candidateIds,
      theme: q.theme,
      year: '',
      scope: '',
      date: '',
    })),
    ...voteCases.map((item) => ({
      id: 'vote-' + item.id,
      type: 'vote',
      title: item.title,
      text: [
        item.candidateRecord.name,
        ...item.ballots.map(
          (b) =>
            `${chambers[b.chamber]}, scrutin${b.number === null ? '' : ' n° ' + b.number} du ${formatDate(b.date)}. ${b.shortTitle}. ${positionLabel(b.position, b)}. ${b.title}`,
        ),
        item.note,
      ].join(' '),
      url: voteCasePath(item.id),
      candidate: item.candidate,
      theme: item.measure.theme,
      year: '',
      scope: '',
      date: '',
    })),
    ...independentGroups.map(({ ballot, records }) => {
      const subject =
        ballot.number === null
          ? ballot.shortTitle
          : 'Scrutin n° ' + ballot.number + ' · ' + ballot.shortTitle;
      return {
        id: 'scrutin-' + ballot.id,
        type: 'vote',
        title: subject,
        text: [
          chambers[ballot.chamber],
          formatDate(ballot.date),
          ballot.title,
          ...records.map(
            ({ candidate, position }) =>
              candidate.name + ' · ' + positionLabel(position, ballot),
          ),
        ].join('. '),
        url: contextualBallotPath(ballot.id),
        candidate: '',
        candidates: records.map(({ position }) => position.candidate),
        theme: '',
        themes: [...new Set(ballotThemes(ballot.id))],
        year: ballot.date.slice(0, 4),
        scope: '',
        date: ballot.date,
      };
    }),
    ...proposalTracks.map((track) => ({
      id: 'evolution-' + track.id,
      type: 'evolution',
      title: track.title,
      text: [
        candidateById(track.candidate).name,
        ...track.states.map(
          (state) =>
            `${state.edition} (${state.date.value}). ${state.statement}`,
        ),
        track.note,
      ].join(' '),
      url: '/evolution/#dossier=' + track.id,
      candidate: track.candidate,
      theme: track.theme,
      year: '',
      scope: '',
      date: '',
    })),
    ...agenda.events.map((event) => ({
      id: 'agenda-' + event.id,
      type: 'agenda',
      title: event.title,
      text: [
        candidateById(event.candidate).name,
        agenda.cities.find((city) => city.id === event.city)?.name,
        formatDate(event.date),
        event.latestPossibleDate && formatDate(event.latestPossibleDate),
        event.venue,
        event.note,
      ]
        .filter(Boolean)
        .join(' · '),
      url: '/agenda/#' + event.id,
      candidate: event.candidate,
      theme: '',
      year: sourceYear([event.source, ...(event.additionalSources ?? [])]),
      scope: '',
      date: event.date,
    })),
    ...statements.map((row) => ({
      id: 'verification-' + row.id,
      type: 'verification',
      title: row.title,
      text: [
        row.speaker,
        row.quote,
        row.period,
        row.result.label,
        row.context,
        row.reference.title,
      ].join(' · '),
      url: '/economie/declarations/#' + row.id,
      candidate: row.candidate ?? '',
      theme: row.theme ?? '',
      year: row.statement.date?.slice(0, 4) ?? '',
      scope: '',
      date: row.statement.date ?? '',
    })),
    ...patrimoineProfiles.map((person) => ({
      id: `patrimoine-${person.id}`,
      type: 'repere',
      title: `Patrimoine déclaré de ${person.name}`,
      summary: 'Déclarations, montants et passages des sources officielles.',
      text: `Déclarations de situation patrimoniale HATVP ${person.declarations.map(({ label }) => label).join(' · ')}`,
      url: patrimoineUrl(person.id),
      candidate: candidates.some(({ id }) => id === person.id) ? person.id : '',
      theme: '',
      year: '',
      scope: '',
      date: person.declarations[0].referenceDate ?? '',
    })),
    ...patrimoine.municipal.map((mandate) => ({
      id: `patrimoine-municipal-${mandate.id}`,
      type: 'repere',
      title: `Mandat municipal de ${mandate.name}`,
      summary: `${mandate.office}. Sources du mandat et registre HATVP.`,
      text: [
        mandate.office,
        'Patrimoine et intérêts des élus locaux. HATVP.',
        ...mandate.interests.map(({ label }) => label),
      ].join(' · '),
      url: municipalPatrimoineUrl(mandate.id),
      candidate: candidates.some(({ id }) => id === mandate.id)
        ? mandate.id
        : '',
      theme: '',
      year: '',
      scope: '',
      date: mandate.since,
    })),
    ...candidates.map((candidate) => ({
      id: `candidat-${candidate.id}`,
      type: 'candidat',
      title: candidate.name,
      ...(candidate.biography ? { summary: candidate.biography[0].text } : {}),
      text: [
        candidate.party,
        candidate.status,
        candidate.note,
        ...(candidate.biography ?? []).map(({ text }) => text),
        candidate.programmeReview || withProgramme.has(candidate.id)
          ? 'Programme et propositions documentées.'
          : '',
      ]
        .filter(Boolean)
        .join(' '),
      url: `/candidats/${candidate.id}/`,
      candidate: candidate.id,
      ...(candidate.withdrawnOn ? { withdrawnOn: candidate.withdrawnOn } : {}),
      theme: '',
      year: '',
      scope: '',
      date: '',
    })),
    ...(await campaignBriefs()).map(({ article, event, href }) => ({
      id: 'breve-' + article.id,
      type: 'breve',
      title: article.data.title,
      summary: article.data.description,
      text: [
        article.data.description,
        event.candidates.map((id) => candidateById(id).name).join(' '),
        article.body,
      ].join(' '),
      url: href,
      candidate: '',
      candidates: event.candidates,
      theme: '',
      year: article.data.published.slice(0, 4),
      scope: '',
      date: article.data.published,
    })),
    ...articles.map((article) => ({
      id: `dossier-${article.id}`,
      type: 'dossier',
      title: article.data.title,
      summary: article.data.description,
      text: `${article.data.description} ${article.id.replaceAll('-', ' ')} ${article.body || ''}`,
      url: `/dossiers/${article.id}/`,
      candidate: '',
      theme: '',
      themes: article.data.themes,
      year: article.data.published.slice(0, 4),
      scope: '',
      date: article.data.published,
    })),
    ...sources.map((source) => {
      const facets = sourceFacets.get(source.id);
      return {
        id: `source-${source.id}`,
        type: 'source',
        title: source.title,
        text: source.kind,
        url: source.url,
        candidate: '',
        candidates: [
          ...new Set([
            ...(facets?.candidates ?? []),
            ...candidates
              .filter(
                (c) =>
                  c.statusSource === source.id ||
                  c.biography?.some(
                    ({ reference }) => reference.sourceId === source.id,
                  ),
              )
              .map((c) => c.id),
          ]),
        ],
        theme: '',
        themes: [...(facets?.themes ?? [])],
        year: publicationYear(source),
        scope: source.kind === 'archive' ? 'archive' : '',
        date: source.published || '',
      };
    }),
    ...polls.map((poll) => ({
      id: `sondage-${poll.id}`,
      type: 'sondage',
      title: `${poll.institute} · ${poll.scenario} · ${pollReferenceDate(poll)}`,
      text: `${poll.commissioner} ${poll.results.map((result) => result.name).join(' ')} ${poll.method}`,
      url: `/sondages/#enquete=${poll.id}`,
      candidate: '',
      candidates: poll.results.map((result) => result.id),
      theme: '',
      year: pollReferenceDate(poll).slice(0, 4),
      scope: '',
      date: pollReferenceDate(poll),
    })),
    ...specialStudies.map((study) => {
      const date = study.publication?.date ?? study.fieldworkEnd;
      return {
        id: `etude-${study.id}`,
        type: 'sondage',
        title: study.title,
        summary: study.scope,
        text: [
          study.institute,
          study.commissioner,
          study.population,
          ...study.tables.map((table) => table.title),
        ].join(' '),
        url: `/sondages/enquetes/#${study.id}`,
        candidate: '',
        theme: '',
        year: date.slice(0, 4),
        scope: '',
        date,
      };
    }),
    ...everydayTools.map(({ id: key, href, title, searchTerms, summary }) => {
      const id = 'outil-economie-simulateurs-' + key;
      return {
        id,
        type: 'simulateur',
        url: href,
        title,
        text: simulatorSearchText(id, summary + ' ' + searchTerms + '.'),
        summary,
        candidate: '',
        theme: '',
        year: '',
        scope: '',
        date: '',
      };
    }),
    ...consultationData.items.map((item) => ({
      id: 'consultation-' + item.id,
      type: 'consultation',
      title: item.title,
      url: item.url,
      text: [
        item.position.fr,
        item.impact.fr,
        item.followUp.fr,
        item.question.en,
        item.position.en,
      ].join(' '),
      summary: item.position.fr,
      candidate: item.candidate,
      theme: item.theme,
      year: '',
      scope: '',
      date: '',
    })),
    ...retirementEntries(),
    ...readerEntries.map(([type, url, title, text]) => {
      const id = readerEntryId(url);
      return {
        id,
        type,
        url,
        title,
        text: simulatorSearchText(id, text),
        candidate: '',
        theme: url.startsWith('/numerique/') ? 'numerique' : '',
        year: '',
        scope: '',
        date: '',
      };
    }),
    ...economy.map((series) => ({
      id: 'indicateur-' + series.id,
      type: 'indicateur',
      title: series.title,
      text: `France · Eurostat · ${series.unit} · ${series.description}`,
      url: '/economie/' + series.id + '/',
      candidate: '',
      theme: '',
      year: '',
      scope: '',
      date: '',
    })),
    ...events.map((event) => ({
      id: `evenement-${event.id}`,
      type: 'evenement',
      title: event.title,
      text: `${event.date} ${event.description}`,
      url: `/campagne/#${event.id}`,
      candidate: '',
      candidates: event.candidates,
      theme: '',
      // Only document publication dates belong to the publication-year facet.
      year: event.dateKind === 'publication' ? event.date.slice(0, 4) : '',
      scope: '',
      date: event.date,
    })),
  ];
}
