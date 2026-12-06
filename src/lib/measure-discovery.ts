import type { Measure } from './data';
import { digitalTopicByMeasure, digitalTopics } from './digital-data';
import { questionThemes, questionsForMeasureVersion } from './questions';

const themeLabels = new Map(questionThemes.map(({ id, label }) => [id, label]));
const topicLabels = new Map(digitalTopics.map(({ id, label }) => [id, label]));
const groupLabels = new Map(
  digitalTopics.flatMap(({ groups }) =>
    groups.flatMap(({ label, entries }) =>
      entries.map(({ measure }) => [measure.id, label] as const),
    ),
  ),
);

export function measureDiscovery(
  measure: Pick<Measure, 'id' | 'theme' | 'revision' | 'sourceRefs'>,
): { themes: string[]; terms: string[] } {
  const versionId = measure.id + '-v' + measure.revision;
  const topic = digitalTopicByMeasure.get(measure.id);
  const themes = new Set<string>();
  if (topic && measure.theme !== 'numerique') themes.add('numerique');
  for (const question of questionsForMeasureVersion(measure.id, versionId)) {
    if (
      question.theme !== measure.theme &&
      question.entries.some(({ version }) => version.id === versionId)
    )
      themes.add(question.theme);
  }
  return {
    themes: [...themes],
    terms: [
      ...new Set([
        ...Array.from(themes, (theme) => themeLabels.get(theme)),
        topic ? topicLabels.get(topic) : undefined,
        groupLabels.get(measure.id),
        ...measure.sourceRefs.map(({ fact }) => fact?.subject),
      ]),
    ].filter((term): term is string => Boolean(term)),
  };
}
