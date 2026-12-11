import translations from '../data/english-digital.json';

const dictionary: Record<string, string> = translations;

export function englishDigitalCopy(original: string) {
  return Object.hasOwn(dictionary, original) ? dictionary[original] : original;
}

export function englishDigitalLawPath(slug: string) {
  return '/en/digital/law/' + (slug ? slug + '/' : '');
}

export function englishDigitalComparePath(axis: string) {
  return '/en/digital/compare/' + (axis === 'cybersecurite' ? '' : axis + '/');
}
