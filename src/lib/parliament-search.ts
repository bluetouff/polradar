import { createHash } from 'node:crypto';
import { z } from 'astro/zod';
import rollCallSubjects from '../data/legislative-vote-subjects.json';
import searchTitles from '../data/english-parliamentary-search-titles.json';
import { candidates, themes } from './data';
import { archiveBallots, archiveMetadata } from './parliamentary-archives';
import { complementXVII, register } from './parliamentary-register';
import { senateRegister } from './senate-documents';
import {
  ballotThemes,
  contextualBallotPath,
  legislativeVotes,
  voteCases,
} from './votes-data';
import { englishBallot } from './english-votes';
import {
  englishSenateDocumentType,
  senateDocumentTitle,
} from './senate-document-titles';
import {
  englishIndividualAct,
  englishParliamentDocument,
} from './english-parliament';
import { readingNote } from './english-reference';
import { sourceTitle } from './english-source-titles';
import {
  assemblyVoteData,
  foldAct,
  officialParliamentURL,
} from './parliament-search-types';
import type {
  ActIndex,
  Mention,
  ParliamentaryAct,
} from './parliament-search-types';

// Each group describes one required part of the subject. Its entries are alternatives.
const answerSubjects = z
  .record(
    z.string(),
    z
      .array(z.array(z.string().trim().min(2).max(80)).min(1).max(8))
      .min(2)
      .max(4),
  )
  .parse(rollCallSubjects);
const editorialBallotIDs = new Set(legislativeVotes.ballots.map((b) => b.id));
for (const id of Object.keys(answerSubjects)) {
  if (!editorialBallotIDs.has(id))
    throw new Error('Sujet de réponse associé à un scrutin inconnu : ' + id);
}

const rows = new Map<string, ParliamentaryAct>();
const primarySources = new Map<string, string>();
const translatedSearchTitles: Record<string, string> = searchTitles;
function add(row: ParliamentaryAct) {
  officialParliamentURL(row.source);
  if (rows.has(row.id)) throw new Error('Acte en double : ' + row.id);
  const translation =
    row.titreEn ??
    (Object.hasOwn(translatedSearchTitles, row.titre)
      ? translatedSearchTitles[row.titre]
      : undefined) ??
    englishIndividualAct(row.titre) ??
    senateDocumentTitle(row.id, row.titre);
  if (translation) row.titreEn = translation;
  rows.set(row.id, row);
}
const detailedIDs = new Set(register.scrutins.map((b) => b.id));
for (const b of [...register.scrutins, ...complementXVII]) {
  const mentions: Mention[] = [];
  for (const p of b.positions) {
    if (p.vote) mentions.push([p.candidat, p.vote, 'vote']);
    for (const m of p.misesAuPoint) mentions.push([p.candidat, m.vote, 'note']);
  }
  add({
    id: b.id,
    date: b.date,
    institution: 'assemblee',
    nature: 'vote',
    titre: b.objet,
    ...(b.objetEn ? { titreEn: b.objetEn } : {}),
    source: b.source,
    mentions,
    ...(!detailedIDs.has(b.id)
      ? {
          releve: {
            decision: b.decision,
            type: b.type,
            totaux: b.totaux,
            positions: b.positions,
          },
        }
      : {}),
  });
  primarySources.set(b.source, b.id);
}
const attached = new Map<string, string>();
for (const b of archiveBallots) {
  const mentions: Mention[] = [];
  for (const p of b.positions) {
    if (p.vote) mentions.push([p.candidat, p.vote, 'vote']);
    for (const position of p.intentions)
      mentions.push([p.candidat, position, 'note']);
  }
  const documents = [
    ...(b.textes ?? []).map((url) => ({ title: 'Texte soumis au vote', url })),
    ...(b.procesVerbal ?? []).map((url) => ({
      title: 'Point du procès-verbal',
      url,
    })),
  ];
  add({
    id: b.id,
    date: b.date,
    institution: b.institution,
    nature: 'vote',
    titre: b.objet,
    ...(b.objetEn ? { titreEn: b.objetEn } : {}),
    source: b.source,
    mentions,
    ...(documents.length ? { documents } : {}),
  });
  primarySources.set(b.source, b.id);
  if (b.scrutinEditorial) attached.set(b.scrutinEditorial, b.id);
}
for (const b of senateRegister.documents) {
  add({
    id: b.id,
    date: b.dateDepot,
    institution: 'senat',
    nature: b.categorie === 'rapport' ? 'rapport' : 'depot',
    titre: b.titre,
    intitule: b.nature,
    intituleEn: englishSenateDocumentType(b.nature),
    source: b.source,
    mentions: b.signatures.map((p) => [p.candidat, p.role, 'signature']),
  });
}
const references = new Map<string, string[]>();
for (const c of voteCases)
  for (const link of c.links) {
    const values = references.get(link.ballotId) ?? [];
    if (!values.includes(c.measure.theme)) values.push(c.measure.theme);
    references.set(link.ballotId, values);
  }
// The threshold is stated in the sitting report, separately from the roll call.
// Attach supplementary references without changing published ballot snapshots.
const session11 =
  'https://www.assemblee-nationale.fr/dyn/17/comptes-rendus/seance/session-ordinaire-de-2026-2027/premiere-seance-du-vendredi-11-decembre-2026';
const session14 =
  'https://www.assemblee-nationale.fr/dyn/17/comptes-rendus/seance/session-ordinaire-de-2026-2027/premiere-seance-du-lundi-14-decembre-2026';
const censureSessions = new Map([
  ['an17-10419', session11],
  ['an17-10420', session11],
  ['an17-10421', session14],
  ['an17-10422', session14],
  ['an17-10423', session14],
  ['an17-10424', session14],
]);
// These motions are also documented in the Assembly's roll-call dataset.
// Use the exact record and field, not a pending sitting report.
const recordedThresholds = new Set([
  'an17-10460',
  'an17-10461',
  'an17-10462',
  'an17-10463',
  'an17-10503',
  'an17-10504',
  'an17-10505',
  'an17-10506',
]);
const speakers: Record<string, [string, string]> = {
  'Loïc Prud’homme': ['PA719578', '1184463'],
  'Rémy Rebeyrotte': ['PA722398', '1184575'],
};
for (const b of legislativeVotes.ballots) {
  const source = b.source.url.replace(
    'https://questions.assemblee-nationale.fr/dyn/',
    'https://www.assemblee-nationale.fr/dyn/',
  );
  const linkedID = attached.get(b.id) ?? primarySources.get(source);
  const editorial = englishBallot(b);
  const shortTitleEn =
    editorial.language === 'en' ? editorial.title : undefined;
  const row: ParliamentaryAct = linkedID
    ? rows.get(linkedID)!
    : {
        id: b.id,
        date: b.date,
        institution: b.chamber,
        nature: 'vote',
        titre: b.title,
        source: b.source.url,
        mentions: b.positions.map(
          (p) => [p.candidate, p.choice, 'vote'] as Mention,
        ),
      };
  if (row.date !== b.date || row.institution !== b.chamber)
    throw new Error('Scrutin de référence incompatible : ' + b.id);
  if (
    linkedID &&
    b.positions.some(
      (p) =>
        !row.mentions.some(
          ([c, v, k]) => p.candidate === c && p.choice === v && k === 'vote',
        ),
    )
  )
    throw new Error('Attribution discordante : ' + b.id);
  row.intitule = b.shortTitle;
  row.intituleEn = shortTitleEn;
  const subjects = answerSubjects[b.id];
  if (!subjects || row.scrutinEditorial)
    throw new Error('Sujet absent ou scrutin déjà associé : ' + b.id);
  row.scrutinEditorial = b.id;
  row.sujetsReponse = subjects;
  const themes = [
    ...new Set([...(references.get(b.id) ?? []), ...ballotThemes(b.id)]),
  ];
  row.themes = themes.length ? themes.sort() : undefined;
  const session =
    b.kind === 'motion-censure' ? censureSessions.get(b.id) : undefined;
  const documents = [...(b.documents ?? [])];
  if (session)
    documents.push({
      title: 'Compte rendu de séance · majorité requise pour la censure',
      url: officialParliamentURL(session),
    });
  if (!session && b.kind === 'motion-censure' && recordedThresholds.has(b.id)) {
    documents.push({
      title: `Assemblée nationale · VTANR5L17V${b.number} · syntheseVote.nbrSuffragesRequis`,
      url: assemblyVoteData,
    });
  }
  if (documents.length) {
    row.documents = [
      ...new Map(
        [...(row.documents ?? []), ...documents].map((doc) => [doc.url, doc]),
      ).values(),
    ];
  }
  const link = voteCases.find((c) => c.links.some((l) => l.ballotId === b.id));
  if (link) row.dossier = '/votes/dossiers/' + link.id + '/#scrutin-' + b.id;
  else if (b.relatedProposals?.length) row.dossier = contextualBallotPath(b.id);
  if (!linkedID) add(row);
  for (const speech of b.speeches ?? []) {
    const person = speakers[speech.speaker];
    if (!person || b.id !== 'an15-389')
      throw new Error('Intervention sans repère officiel');
    add({
      id: 'intervention-' + person[0] + '-' + person[1],
      date: b.date,
      institution: b.chamber,
      nature: 'intervention',
      titre: speech.summary,
      intitule: b.shortTitle,
      intituleEn: shortTitleEn,
      intervenant: speech.speaker,
      source: speech.url + '#' + person[1],
      mentions: [],
      themes: row.themes,
    });
  }
}
const digitalSubjects = [
  /\b(?:numeriques?|intelligences? artificielles?|algorithmes?|algorithmiques?)\b/u,
  /\b(?:cyber ?(?:securite|criminalite|defense|attaques?|harcelement|violences?|resilience|solidarite)|cryptologie|cryptographie|chiffrement|messageries? chiffrees?)\b/u,
  /\b(?:donnees (?:a caractere )?personnelles|rgpd|espace europeen des donnees de sante|gouvernance des donnees|donnees ouvertes|open data)\b/u,
  /\b(?:internet|communications electroniques|telecommunications?|plateformes? en ligne|services? en ligne|reseaux sociaux|fibre optique|cryptoactifs?|blockchain)\b/u,
];
const englishDocuments = new Map<string, string>();
for (const row of rows.values()) {
  for (const document of row.documents ?? []) {
    officialParliamentURL(document.url);
    if (englishDocuments.has(document.title)) continue;
    const catalogue = sourceTitle(document.title, 'en');
    const reading = readingNote(document.title);
    const label =
      englishParliamentDocument(document.title) ??
      (catalogue.lang === 'en' ? catalogue.text : undefined) ??
      (reading.lang === 'en' ? reading.text : undefined);
    if (label) englishDocuments.set(document.title, label);
  }
  // The common ELAN bill title alone cannot identify the subject of an amendment.
  const subject = foldAct(row.titre + ' ' + (row.intitule ?? '')).replaceAll(
    'evolution du logement de l amenagement et du numerique',
    ' ',
  );
  if (digitalSubjects.some((pattern) => pattern.test(subject))) {
    row.themes = [...new Set([...(row.themes ?? []), 'numerique'])].sort();
  }
}
// Stable byte order is the same on every reader, irrespective of locale.
const actes = [...rows.values()].sort((a, b) =>
  a.date === b.date
    ? a.id < b.id
      ? -1
      : a.id > b.id
        ? 1
        : 0
    : a.date > b.date
      ? -1
      : 1,
);
export const searchIndex: ActIndex = {
  version: 1,
  empreinte: createHash('sha256').update(JSON.stringify(actes)).digest('hex'),
  candidats: Object.fromEntries(candidates.map((c) => [c.id, c.name])),
  titresDocumentsEn: Object.fromEntries(englishDocuments),
  themes: {
    ...Object.fromEntries(themes.map((t) => [t.id, t.label])),
    numerique: 'Numérique',
  },
  assembleeXVII: {
    scrutinsExamines: register.sources.find((s) => s.legislature === 17)!
      .scrutinsExamines,
    scrutinsAvecMention: actes.filter((b) => b.id.startsWith('VTANR5L17V'))
      .length,
    source: register.sources.find((s) => s.legislature === 17)!.archives
      .scrutins.url,
    personnes: register.personnes,
    mandats: register.mandats,
    groupes: register.groupes,
  },
  seancesEurope: archiveMetadata.sessionsEurope.map((d) => d.date).sort(),
  sessionsSenat: archiveMetadata.sessionsSenat,
  actes,
};
