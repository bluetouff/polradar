import illustrations from '../data/brief-illustrations.json' with { type: 'json' };

export const briefIllustrationWidth = 840;
export const briefIllustrationHeight = 460;
export const briefInk = { r: 23, g: 55, b: 70 };

/** @param {unknown} id */
export function isBriefId(id) {
  return (
    typeof id === 'string' &&
    id.length <= 140 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)
  );
}

/**
 * @param {unknown} alt
 * @returns {alt is string}
 */
export function isBriefIllustrationAlt(alt) {
  return (
    typeof alt === 'string' &&
    alt.length > 0 &&
    alt.length <= 250 &&
    alt === alt.trim() &&
    !/[\u0000-\u001f\u007f-\u009f]/.test(alt)
  );
}

/** @param {string} id */
export function briefIllustration(id) {
  if (!isBriefId(id) || !Object.hasOwn(illustrations, id)) return;
  const alt = /** @type {Record<string, string>} */ (illustrations)[id];
  if (!isBriefIllustrationAlt(alt)) return;
  return {
    src: `/illustrations/breves/${id}.png`,
    url: `/partage/breves/${id}.png`,
    alt,
  };
}

/** @param {string} pathname */
export function briefIllustrationFor(pathname) {
  const id = /^\/breves\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (id) return briefIllustration(id);
}
