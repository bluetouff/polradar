import { englishDocumentAuthor } from './english-document-author.mjs';
import translations from '../data/english-policy-dossiers.json';
import { attributionLabel } from './attribution.mjs';
import { candidateById, engagements, measures, type Engagement } from './data';
import { programmeEdition } from './english-programme-editions';
import {
  englishPolicy,
  englishPolicyDetail,
  englishScope,
  englishTopics,
} from './english';

const byDossier = Map.groupBy(measures, ({ parentId }) => parentId);
const lookup = (dictionary: Record<string, string>, original: string) =>
  Object.hasOwn(dictionary, original)
    ? { text: dictionary[original], lang: 'en' as const }
    : { text: original, lang: 'fr' as const };

export const englishPolicyDossierPath = (id: string) =>
  '/en/policy-dossiers/' + id + '/';

export function englishPolicyDossier(item: Engagement) {
  const title = lookup(translations.titles, item.title);
  const note = item.note ? lookup(translations.notes, item.note) : null;
  const candidate = candidateById(item.candidate);
  const topic = englishTopics.find(({ id }) => id === item.theme)!;
  const attributed = attributionLabel(item, candidate.name);
  const author = englishDocumentAuthor(attributed);
  const records = byDossier.get(item.id) ?? [];
  const first =
    records.find(
      ({ title, description }) =>
        title === item.bullets[0] || description === item.bullets[0],
    ) ?? records[0];
  const lead = first ? englishPolicy(first) : null;
  const editionCopy = records
    .filter(({ edition }) => edition === item.edition)
    .map(englishPolicyDetail)
    .find((detail) => detail)?.edition;
  return {
    id: item.id,
    title,
    note,
    lead:
      lead && lead.lang === 'en' && !lead.machineTranslated
        ? { text: lead.summary, lang: lead.lang }
        : null,
    candidate,
    topic,
    author,
    records,
    scope: englishScope[item.scope],
    url: englishPolicyDossierPath(item.id),
    edition: editionCopy
      ? { text: editionCopy, lang: 'en' as const }
      : programmeEdition(item.edition, 'en'),
    history: item.history.map(({ date, event, summary }) => ({
      date,
      event: lookup(translations.events, event),
      summary: lookup(translations.summaries, summary),
    })),
  };
}

export function englishPolicyDossierPresentations() {
  return engagements.flatMap((item) => {
    const dossier = englishPolicyDossier(item);
    const { lead, title, note, history } = dossier;
    if (
      title.lang !== 'en' ||
      (note && note.lang !== 'en') ||
      history.some(
        ({ event, summary }) => event.lang !== 'en' || summary.lang !== 'en',
      )
    )
      return [];
    return [
      {
        id: item.id,
        title: title.text,
        ...(lead?.lang === 'en' ? { summary: lead.text } : {}),
        ...(note ? { note: note.text } : {}),
        url: dossier.url,
        candidateId: item.candidate,
        topicId: item.theme,
        author: dossier.author,
        scope: item.scope,
        sourceIds: item.sources,
        recordVersions: dossier.records.map(
          ({ id, revision }) => id + '-v' + revision,
        ),
        history: history.map(({ date, event, summary }) => ({
          date,
          event: event.text,
          summary: summary.text,
        })),
        review: 'editorial',
      },
    ];
  });
}
