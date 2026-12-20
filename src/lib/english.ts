import { createHash } from 'node:crypto';
import translations from '../data/english-v1.json';
import candidateDetails from '../data/english-candidate-details.json';
import policyTranslations from '../data/english-policy-translations.json';
import detailTranslations from '../data/english-policy-details.json';
import versionDetailTranslations from '../data/english-policy-version-details.json';
import versionTranslations from '../data/english-policy-versions.json';
import { matchesComparisonTheme } from './compare-selection';
import { isCoalitionProjectMeasure } from './coalition-project';
import {
  candidates,
  measures,
  sources,
  themes,
  versions,
  type Candidate,
  type Measure,
  type MeasureVersion,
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
  archive: 'Historical record',
} as const;

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'long',
  timeZone: 'UTC',
});

export function englishDate(value: string) {
  return dateFormatter.format(new Date(value));
}

const documentDateTypes = {
  depot: 'Filed',
  declaration: 'Statement',
  publication: 'Published',
  'mise-a-jour': 'Updated',
  edition: 'Campaign edition',
  consultation: 'Accessed',
};

export function englishDocumentDate(date: { value: string; kind: string }) {
  const { value, kind } = date;
  const label = documentDateTypes[kind as keyof typeof documentDateTypes];
  if (!label) throw Error('Unknown evidence date type ' + kind);
  const formatted =
    value.length === 4
      ? value
      : value.length === 7
        ? new Intl.DateTimeFormat('en-GB', {
            year: 'numeric',
            month: 'long',
            timeZone: 'UTC',
          }).format(new Date(value + '-01'))
        : englishDate(value);
  return { value, kind, label, formatted };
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
const machinePolicies = new Map(Object.entries(policyTranslations));
const earlierPolicies = new Map(Object.entries(versionTranslations));
type PolicyDetail = {
  from: string;
  edition: string;
  beneficiaries?: string;
  timing?: string;
  financing?: string;
  locators: string[];
  metrics?: Record<string, { label: string; unit: string; condition?: string }>;
  amounts?: { label: string; unit: string; condition?: string }[];
};
const policyDetails = new Map<string, PolicyDetail>(
  Object.entries(detailTranslations),
);
const policyVersionDetails = new Map<string, PolicyDetail>(
  Object.entries(versionDetailTranslations),
);
const policyOrder = new Map(
  [...policies.keys()].map((id, index) => [id, index]),
);
const currentMeasures = Map.groupBy(
  measures.filter(({ scope }) => scope !== 'archive'),
  ({ candidate }) => candidate,
);

const candidateNotes: Record<string, string> = candidateDetails.status;
const candidateBiographies: Record<string, string> = candidateDetails.biography;

export function englishCandidateNote(candidate: Candidate) {
  return Object.hasOwn(candidateNotes, candidate.note)
    ? { text: candidateNotes[candidate.note], lang: 'en' }
    : { text: candidate.note, lang: 'fr' };
}

export function englishBackground(candidate: Candidate) {
  const prior = biography.get(candidate.id);
  return (candidate.biography ?? []).map(({ text, reference }) => {
    const translated = Object.hasOwn(candidateBiographies, text)
      ? candidateBiographies[text]
      : prior?.from === fingerprint([text, referenceKey(reference)])
        ? prior.summary
        : undefined;
    return {
      text: translated ?? text,
      lang: translated ? 'en' : 'fr',
      source: englishSource(reference.sourceId, reference),
    };
  });
}

function policyFingerprint(
  measure: Pick<
    Measure,
    'revision' | 'scope' | 'title' | 'description' | 'sourceRefs'
  >,
) {
  return fingerprint([
    measure.revision,
    measure.scope,
    measure.title,
    measure.description,
    measure.sourceRefs.map(referenceKey),
  ]);
}

function verifiedPolicyDetail(
  measure: MeasureVersion['snapshot'] & { revision: number },
  translation: PolicyDetail | undefined,
) {
  if (!translation) return undefined;
  const from = fingerprint([
    policyFingerprint(measure),
    measure.edition,
    measure.beneficiaries,
    measure.timing,
    measure.financing,
    measure.metrics,
    measure.amounts,
    measure.sourceRefs.map(({ fields }) => fields ?? []),
  ]);
  return translation.from === from ? translation : undefined;
}

export function englishPolicyDetail(measure: Measure) {
  return verifiedPolicyDetail(measure, policyDetails.get(measure.id));
}

export function englishPolicyVersionDetail(
  measure: Measure,
  version: MeasureVersion,
) {
  if (version.number === measure.revision) return englishPolicyDetail(measure);
  return verifiedPolicyDetail(
    { ...version.snapshot, revision: version.number },
    policyVersionDetails.get(version.id),
  );
}

export function englishPolicy(measure: Measure) {
  const key = policyFingerprint(measure);
  const curated = policies.get(measure.id);
  const translation = machinePolicies.get(measure.id);
  const editorial = curated?.from === key ? curated : undefined;
  const current =
    !editorial && translation?.[0] === key ? translation : undefined;
  const reviewed = editorial || current?.[3] === 'reviewed';
  const recordHref = reviewed ? '/en/records/' + measure.id + '/' : undefined;
  return {
    versionId: measure.id + '-v' + measure.revision,
    title: editorial?.title ?? current?.[1] ?? measure.title,
    summary: editorial?.summary ?? current?.[2] ?? measure.description,
    lang: editorial || current ? 'en' : 'fr',
    machineTranslated: Boolean(current && current[3] !== 'reviewed'),
    scope: englishScope[measure.scope as keyof typeof englishScope],
    recordHref,
    detailHref:
      recordHref && englishPolicyDetail(measure) ? recordHref : undefined,
    href: '/mesures/' + measure.id + '/#version-' + measure.revision,
    checked: englishDate(measure.checked),
    sources: measure.sourceRefs.map((ref) => englishSource(ref.sourceId, ref)),
  };
}

export function englishPolicyVersion(
  measure: Measure,
  version: MeasureVersion,
) {
  const { snapshot, number } = version;
  const current = englishPolicy(measure);
  if (number === measure.revision) return current;

  const recordHref =
    current.recordHref && current.recordHref + '#' + version.id;

  const copy = earlierPolicies.get(version.id);
  if (copy?.[0] === policyFingerprint({ ...snapshot, revision: number })) {
    return {
      versionId: version.id,
      title: copy[1],
      summary: copy[2],
      lang: 'en',
      machineTranslated: false,
      recordHref,
      detailHref: undefined,
    };
  }

  // Metadata may change while the cited wording remains identical.
  const sameText =
    snapshot.title === measure.title &&
    snapshot.description === measure.description;
  return {
    versionId: version.id,
    title: sameText ? current.title : snapshot.title,
    summary: sameText ? current.summary : snapshot.description,
    lang: sameText ? current.lang : 'fr',
    machineTranslated: sameText && current.machineTranslated,
    recordHref: sameText ? recordHref : undefined,
    detailHref: undefined,
  };
}

export function englishPolicyPresentations() {
  const current = measures.flatMap((measure) => {
    const { lang, machineTranslated, title, summary, versionId, recordHref } =
      englishPolicy(measure);
    if (lang === 'fr') return [];
    const topic = englishTopics.find(({ id }) => id === measure.theme);
    const url =
      topic && measure.scope !== 'archive'
        ? englishPolicyPath(measure.candidate, topic.slug) + '#' + versionId
        : undefined;
    return [
      {
        id: measure.id,
        versionId,
        ...(url ? { url } : {}),
        ...(recordHref ? { detailUrl: recordHref } : {}),
        title,
        summary,
        review: machineTranslated ? 'machine' : 'editorial',
      },
    ];
  });
  const byId = new Map(measures.map((measure) => [measure.id, measure]));
  const earlier = versions.flatMap((version) => {
    const measure = byId.get(version.measureId);
    if (!measure || version.number >= measure.revision) return [];
    const copy = englishPolicyVersion(measure, version);
    if (copy.lang !== 'en' || copy.machineTranslated) return [];
    // Older service binaries accept exact-version translations without a dossier URL.
    return [
      {
        id: measure.id,
        versionId: version.id,
        title: copy.title,
        summary: copy.summary,
        review: 'editorial',
      },
    ];
  });
  return [...current, ...earlier];
}

export type EnglishPolicy = ReturnType<typeof englishPolicy>;
const missing = Number.MAX_SAFE_INTEGER;
const preferredOrder = (a: Measure, b: Measure) =>
  (policyOrder.get(a.id) ?? missing) - (policyOrder.get(b.id) ?? missing) ||
  b.checked.localeCompare(a.checked) ||
  a.id.localeCompare(b.id);

function policiesFor(candidate: string, topic: string) {
  return (currentMeasures.get(candidate) ?? [])
    .filter(({ theme }) => theme === topic)
    .sort(preferredOrder);
}

export const englishPolicyPath = (candidate: string, topic: string) =>
  englishCandidatePath(candidate) + 'policies/' + topic + '/';

const measuresByVersion = new Map(
  measures.map((measure) => [`${measure.id}-v${measure.revision}`, measure]),
);

export function englishPolicyRecord(version: string) {
  const measure = measuresByVersion.get(version);
  if (!measure) return undefined;
  const policy = englishPolicy(measure);
  const topic = englishTopics.find(({ id }) => id === measure.theme);
  if (policy.lang !== 'en' || !topic || measure.scope === 'archive')
    return undefined;
  return {
    ...policy,
    href:
      policy.recordHref ??
      englishPolicyPath(measure.candidate, topic.slug) + '#' + version,
  };
}

export function englishPolicyGroups() {
  return englishCandidates.flatMap((candidate) =>
    englishTopics
      .filter(({ id }) =>
        currentMeasures.get(candidate.id)?.some(({ theme }) => theme === id),
      )
      .map((topic) => ({ candidate, topic })),
  );
}

export function englishPolicySelection(candidate: string, topic: string) {
  const rows = policiesFor(candidate, topic);
  return { count: rows.length, excerpts: rows.slice(0, 2).map(englishPolicy) };
}

export function englishPolicyList(candidate: string, topic: string) {
  return policiesFor(candidate, topic).map(englishPolicy);
}

export function englishComparisonRecords(candidate: string, topic: string) {
  return (currentMeasures.get(candidate) ?? [])
    .filter(
      (measure) =>
        matchesComparisonTheme(measure, topic) &&
        !isCoalitionProjectMeasure(measure),
    )
    .sort(preferredOrder);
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
