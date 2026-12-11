import copy from '../data/english-poll-special-studies.json';
import wording from '../data/english-poll-special-text.json';
import pollText from '../data/english-poll-text.json';

const studies: Record<
  string,
  {
    originalTitle: string;
    originalScope: string;
    title: string;
    scope: string;
  }
> = copy;

export function englishStudyText(
  study: { id: string; title: string; scope: string },
  field: 'title' | 'scope',
) {
  const match = studies[study.id.replace(/^notice-/u, '')];
  if (!match) return undefined;
  const source = field === 'title' ? match.originalTitle : match.originalScope;
  return source === study[field] ? match[field] : undefined;
}

export function englishStudyWording(
  field: keyof typeof wording,
  original: string,
) {
  const match: Record<string, string> = wording[field];
  if (Object.hasOwn(match, original)) return match[original];
  const methods: Record<string, string> = pollText.methods;
  if (field === 'method' && Object.hasOwn(methods, original))
    return methods[original];
}
