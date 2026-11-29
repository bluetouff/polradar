/**
 * @param {{id?: string, measures?: string[], groups?: {measures: string[]}[]}} topic
 * @returns {string[]}
 */
export function digitalMeasureIds(topic) {
  if (topic.groups && topic.measures?.length) {
    throw new Error(`Fiches numériques sans groupe : ${topic.id ?? ''}`);
  }
  return (
    topic.groups?.flatMap((group) => group.measures) ?? topic.measures ?? []
  );
}
