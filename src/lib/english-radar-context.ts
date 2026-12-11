import { measures, versions } from './data';
import { englishPolicyVersion, englishTopics } from './english';
import { documentaryChanges, priorities } from './radar/data';
import { englishProgrammeTracks } from './english-programme-evolution';

const topics = new Map(englishTopics.map((topic) => [topic.id, topic]));
const tracks = new Map(
  englishProgrammeTracks.map((track) => [track.id, track]),
);
const records = new Map(measures.map((measure) => [measure.id, measure]));
const snapshots = new Map(versions.map((version) => [version.id, version]));
const prioritiesCopy: Record<string, string> = {
  'Pouvoir d’achat': 'Purchasing power',
  Santé: 'Healthcare',
  Sécurité: 'Public safety',
  'Dette publique': 'Public debt',
  Immigration: 'Immigration',
  Éducation: 'Education',
  'Inégalités et injustices sociales': 'Inequality and social injustice',
  Emploi: 'Employment',
  'Lutte et adaptation au dérèglement climatique':
    'Climate action and adaptation',
  Retraites: 'Pensions',
  Fiscalité: 'Taxation',
  Logement: 'Housing',
  'Conflits internationaux': 'International conflicts',
  'Menace terroriste': 'The threat of terrorism',
  'Sans réponse': 'No answer',
};

export const englishRadarPriorities = priorities && {
  ...priorities,
  survey: {
    ...priorities.survey,
    base:
      priorities.survey.base === 'Ensemble des 1 002 personnes interrogées.'
        ? 'All 1,002 survey respondents.'
        : priorities.survey.base,
    baseLanguage:
      priorities.survey.base === 'Ensemble des 1 002 personnes interrogées.'
        ? 'en'
        : 'fr',
    options: priorities.survey.options.map((option) => ({
      ...option,
      label: prioritiesCopy[option.label] ?? option.label,
      language: Object.hasOwn(prioritiesCopy, option.label) ? 'en' : 'fr',
    })),
  },
  topics: priorities.topics.map((row) => {
    const topic = topics.get(row.id)!;
    return {
      ...row,
      label: topic.label,
      url: '/en/issues/' + topic.slug + '/',
    };
  }),
  proposals: priorities.proposals.map((row) => {
    const version = snapshots.get(row.versionId)!;
    const detail = englishPolicyVersion(records.get(row.id)!, version);
    return { ...row, title: detail.title, language: detail.lang };
  }),
};

export const englishRadarChanges = documentaryChanges
  .slice(0, 8)
  .map((change) => {
    const track = tracks.get(change.after.trackId)!;
    return {
      title: track.title,
      language: track.language,
      name: track.name,
      url: track.url,
      before: track.states.find(({ id }) => id === change.before.id)!,
      after: track.states.find(({ id }) => id === change.after.id)!,
    };
  });
