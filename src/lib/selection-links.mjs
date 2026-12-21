export const comparisonFragment = '#comparaison?';
const comparisonKeys = [
  'theme',
  'c',
  'count',
  'archives',
  'question',
  'revision',
  'resultats',
];

/** Legacy query strings can be read. New links never place a selection in the request URL. */
export function comparisonParameters(address) {
  const carried = address.hash.startsWith(comparisonFragment);
  const query = new URLSearchParams(address.search);
  if (!carried) return { query, carried };
  const fragment = new URLSearchParams(
    address.hash.slice(comparisonFragment.length),
  );
  for (const key of comparisonKeys) {
    if (fragment.has(key)) query.set(key, fragment.get(key) ?? '');
  }
  return { query, carried };
}

export function comparisonPath(parameters, path = '/comparer/') {
  const selection = new URLSearchParams();
  for (const key of comparisonKeys) {
    const value = parameters.get(key);
    if (value) selection.set(key, value);
  }
  return path + (selection.size ? comparisonFragment + selection : '');
}

export function searchSelectionPath(parameters) {
  return '/recherche/' + (parameters.size ? '#' + parameters.toString() : '');
}

export const historyFragment = '#comparaison-historique?';
export const historyKeys = [
  'mesure',
  'mode',
  'avant',
  'apres',
  'dateAvant',
  'dateApres',
  'revision',
];

export function historyParameters(address) {
  return new URLSearchParams(
    address.hash.startsWith(historyFragment)
      ? address.hash.slice(historyFragment.length)
      : address.search,
  );
}

/** @param {Record<string, string | number>} selection */
export function historyPath(selection, path = '/historique/') {
  const values = new URLSearchParams();
  for (const key of historyKeys) {
    if (selection[key] !== undefined) values.set(key, String(selection[key]));
  }
  return path + historyFragment + values;
}
