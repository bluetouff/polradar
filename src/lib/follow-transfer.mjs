export const followFileLimit = 8192;

export function exportFollowChoices({ candidates, themes }) {
  return JSON.stringify({ version: 1, candidates, themes }, null, 2);
}

export function importFollowChoices(raw, choices) {
  if (
    typeof raw !== 'string' ||
    raw.length > followFileLimit ||
    new TextEncoder().encode(raw).byteLength > followFileLimit
  )
    throw new Error('Fichier de choix trop volumineux.');

  const value = JSON.parse(raw);
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    value.version !== 1 ||
    Object.keys(value).length !== 3 ||
    !Object.hasOwn(value, 'candidates') ||
    !Object.hasOwn(value, 'themes')
  )
    throw new Error('Format de choix inconnu.');

  const validate = (items, available) => {
    if (
      !Array.isArray(items) ||
      items.length > available.length ||
      items.some((id) => typeof id !== 'string' || !available.includes(id)) ||
      new Set(items).size !== items.length
    )
      throw new Error('Choix inconnus ou dupliqués.');
    return items;
  };
  return {
    candidates: validate(value.candidates, choices.candidates),
    themes: validate(value.themes, choices.themes),
  };
}
