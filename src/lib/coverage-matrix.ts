export type MatrixRecord = {
  id: string;
  candidate: string;
  theme: string;
  scope: string;
  edition: string;
  documents: string[];
  topics: string[];
};
export type MatrixFilter = {
  candidate?: string;
  document?: string;
  theme?: string;
  scope?: string;
  edition?: string;
  topic?: string;
  sourceYear?: string;
  sourceKind?: string;
};
export type MatrixReferences = Record<string, { year: string; kind: string }>;
export function countCoverage(
  records: MatrixRecord[],
  filters: MatrixFilter = {},
  references: MatrixReferences = {},
) {
  const byTheme: Record<string, number> = Object.create(null);
  const scopesByTheme: Record<string, Record<string, number>> = Object.create(
    null,
  );
  const documentsByTheme = new Map<string, Set<string>>();
  const docs = new Set<string>(),
    candidates = new Set<string>(),
    ids = new Set<string>();
  const bySource = Boolean(filters.sourceYear || filters.sourceKind);
  for (const row of records) {
    if (
      (filters.candidate && filters.candidate !== row.candidate) ||
      (filters.theme && filters.theme !== row.theme) ||
      (filters.document && !row.documents.includes(filters.document)) ||
      (filters.scope && filters.scope !== row.scope) ||
      (filters.edition && filters.edition !== row.edition) ||
      (filters.topic &&
        !(filters.topic === 'sans-classement'
          ? row.topics.length === 0
          : row.topics.includes(filters.topic)))
    )
      continue;
    const documents = bySource
      ? row.documents.filter((id) => {
          if (filters.document && filters.document !== id) return false;
          const source = Object.hasOwn(references, id)
            ? references[id]
            : undefined;
          return (
            source &&
            (!filters.sourceYear || filters.sourceYear === source.year) &&
            (!filters.sourceKind || filters.sourceKind === source.kind)
          );
        })
      : row.documents;
    if (bySource && documents.length === 0) continue;
    if (ids.has(row.id))
      throw Error('Identifiant de fiche en double : ' + row.id);
    ids.add(row.id);
    candidates.add(row.candidate);
    const themeDocuments = documentsByTheme.get(row.theme) ?? new Set<string>();
    for (const id of documents) {
      docs.add(id);
      themeDocuments.add(id);
    }
    documentsByTheme.set(row.theme, themeDocuments);
    const scopes = (scopesByTheme[row.theme] ??= Object.create(null));
    scopes[row.scope] = (scopes[row.scope] ?? 0) + 1;
    byTheme[row.theme] = (byTheme[row.theme] ?? 0) + 1;
  }
  return {
    measures: ids.size,
    documents: docs.size,
    candidates: candidates.size,
    byTheme,
    scopesByTheme,
    documentsByTheme,
  };
}
