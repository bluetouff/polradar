import { createHash } from 'node:crypto';
import { sources, versions } from './data';
import { readingNote } from './english-reference';
import { sourceTitle } from './english-source-titles';

// Match the original wording, including changes in archived versions.
const titles = Object.fromEntries(
  sources.flatMap(({ title }) => {
    const copy = sourceTitle(title, 'en');
    return copy.lang === 'en' ? [[title, copy.text]] : [];
  }),
);
const locators = Object.fromEntries(
  versions.flatMap(({ snapshot }) =>
    snapshot.sourceRefs.flatMap(({ locator }) => {
      const copy = readingNote(locator);
      return copy.lang === 'en' ? [[locator, copy.text]] : [];
    }),
  ),
);
export const referenceIndex = { titles, locators };
export const referenceDigest = createHash('sha256')
  .update(JSON.stringify(referenceIndex))
  .digest('hex');
