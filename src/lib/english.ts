import { createHash } from 'node:crypto';
import translations from '../data/english-v1.json';
import {
  candidates,
  measures,
  sources,
  themes,
  type Candidate,
  type Measure,
} from './data';

const topicDetails: Record<string, { slug: string; label: string }> = {
  europe: { slug: 'europe', label: 'Europe and foreign policy' },
  fiscalite: { slug: 'budget', label: 'Tax and public finances' },
  immigration: { slug: 'immigration', label: 'Immigration' },
  retraites: { slug: 'pensions', label: 'Pensions' },
  travail: { slug: 'work', label: 'Work and pay' },
  climat: { slug: 'climate', label: 'Climate and energy' },
  securite: { slug: 'justice', label: 'Security and justice' },
  sante: { slug: 'health', label: 'Health' },
  education: { slug: 'education', label: 'Education' },
  institutions: { slug: 'institutions', label: 'Institutions' },
  logement: { slug: 'housing', label: 'Housing' },
  social: { slug: 'welfare', label: 'Social protection' },
};

export const englishTopics = Object.entries(topicDetails).map(
  ([id, details]) => {
    if (!themes.some((theme) => theme.id === id))
      throw new Error('Unknown election topic ' + id);
    return { id, ...details };
  },
);
export type EnglishTopic = (typeof englishTopics)[number];

export const englishCandidates = [...candidates].sort((a, b) =>
  a.id.localeCompare(b.id, 'en'),
);
export const englishCandidatePath = (id: string) =>
  '/en/candidates/' + id + '/';

const statuses: Record<string, string> = {
  Déclarée: 'Declared candidacy',
  'Investi par son parti': 'Nominated by party',
  'Investie par son parti': 'Nominated by party',
  'Désigné par une primaire': 'Selected in a primary',
  'Candidature envisagée': 'Considering a run',
  'Candidate en attente du vote des adhérents': 'Awaiting a membership vote',
  'Candidature retirée': 'Withdrawn',
};

export function englishStatus(candidate: Candidate) {
  return statuses[candidate.status] ?? 'See status in the original dossier';
}

export function englishAffiliation(candidate: Candidate) {
  if (candidate.party === 'Affiliation non renseignée')
    return { name: 'Affiliation not documented' };
  if (candidate.party === 'Sans étiquette') return { name: 'Independent' };
  return { name: candidate.party, lang: 'fr' };
}

export const englishScope = {
  campagne: 'Campaign proposal',
  parti: 'Party position',
  orientation: 'Stated position',
} as const;

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

export function englishDate(value: string) {
  return dateFormatter.format(new Date(value));
}

const sourceIndex = new Map(sources.map((source) => [source.id, source]));
type Reference = Measure['sourceRefs'][number];

export function englishSource(sourceId: string, reference?: Reference) {
  const source = sourceIndex.get(sourceId);
  if (!source) throw new Error('Unknown source ' + sourceId);
  const url = new URL(source.url);
  if (reference?.fragment) url.hash = reference.fragment;
  return {
    title: source.title,
    url: url.href,
    locator: reference?.locator,
    lang: 'fr',
    checked: source.checked,
  };
}

const fingerprint = (values: unknown[]) =>
  createHash('sha256').update(JSON.stringify(values)).digest('hex');
const referenceKey = ({ sourceId, locator, fragment }: Reference) => [
  sourceId,
  locator,
  fragment ?? '',
];

const biography = new Map(Object.entries(translations.biography));
const policies = new Map(Object.entries(translations.policies));
const policyOrder = new Map(
  [...policies.keys()].map((id, index) => [id, index]),
);
const currentMeasures = Map.groupBy(
  measures.filter(({ scope }) => scope !== 'archive'),
  ({ candidate }) => candidate,
);

export function englishBackground(candidate: Candidate) {
  const translation = biography.get(candidate.id);
  const entry = candidate.biography?.find(
    ({ text, reference }) =>
      translation?.from === fingerprint([text, referenceKey(reference)]),
  );
  const original = entry ?? candidate.biography?.[0];
  if (!original) return null;
  return {
    text: entry && translation ? translation.summary : original.text,
    lang: entry ? 'en' : 'fr',
    source: englishSource(original.reference.sourceId, original.reference),
  };
}

function englishPolicy(measure: Measure) {
  const translation = policies.get(measure.id);
  // A revised claim or reference must be translated again before it appears in English.
  const current =
    translation?.from ===
    fingerprint([
      measure.revision,
      measure.scope,
      measure.title,
      measure.description,
      measure.sourceRefs.map(referenceKey),
    ])
      ? translation
      : undefined;
  return {
    title: current?.title ?? measure.title,
    summary: current?.summary ?? measure.description,
    lang: current ? 'en' : 'fr',
    scope: englishScope[measure.scope as keyof typeof englishScope],
    href: '/mesures/' + measure.id + '/',
    checked: englishDate(measure.checked),
    sources: measure.sourceRefs.map((ref) => englishSource(ref.sourceId, ref)),
  };
}

export type EnglishPolicy = ReturnType<typeof englishPolicy>;
const missing = Number.MAX_SAFE_INTEGER;
const preferredOrder = (a: Measure, b: Measure) =>
  (policyOrder.get(a.id) ?? missing) - (policyOrder.get(b.id) ?? missing) ||
  b.checked.localeCompare(a.checked) ||
  a.id.localeCompare(b.id);

export function englishPolicySelection(
  candidate: string,
  topic: string,
  includeOriginal = false,
) {
  const rows = (currentMeasures.get(candidate) ?? []).filter(
    ({ theme }) => theme === topic,
  );
  const excerpts = rows
    .filter(({ id }) => policies.has(id))
    .sort(preferredOrder)
    .map(englishPolicy)
    .filter(({ lang }) => lang === 'en')
    .slice(0, 2);
  if (includeOriginal && rows.length && !excerpts.length) {
    excerpts.push(englishPolicy([...rows].sort(preferredOrder)[0]));
  }
  return { count: rows.length, excerpts };
}

export const comparisonDefaults = {
  left: 'philippe',
  right: 'melenchon',
  topic: 'europe',
};

export function englishComparisonUrl(
  candidate: string,
  topic = comparisonDefaults.topic,
) {
  const other =
    candidate === comparisonDefaults.left
      ? comparisonDefaults.right
      : comparisonDefaults.left;
  return (
    '/en/compare/?' +
    new URLSearchParams({ left: candidate, right: other, topic })
  );
}
