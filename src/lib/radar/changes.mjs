/** @typedef {import('../data').MeasureVersion} Version */

const typedFields = [
  ['scope', 'Portée'],
  ['beneficiaries', 'Public et conditions'],
  ['timing', 'Calendrier'],
  ['financing', 'Financement'],
  ['metrics', 'Indicateurs'],
  ['amounts', 'Montants'],
  ['partyAuthor', 'Attribution'],
];

/** @param {Version} a @param {Version} b */
export function versionFields(a, b) {
  if (a.measureId !== b.measureId || a.number >= b.number) return null;
  const fields = typedFields.flatMap(([key, label]) => {
    const before = a.snapshot[key] ?? null;
    const after = b.snapshot[key] ?? null;
    return JSON.stringify(before) === JSON.stringify(after)
      ? []
      : [{ key, label, before, after }];
  });
  const wording =
    a.snapshot.title !== b.snapshot.title ||
    a.snapshot.description !== b.snapshot.description;
  const sources =
    JSON.stringify(a.snapshot.sourceRefs) !==
    JSON.stringify(b.snapshot.sourceRefs);
  const scopeChanged = a.snapshot.scope !== b.snapshot.scope;
  const attributionChanged =
    JSON.stringify(a.snapshot.partyAuthor) !==
    JSON.stringify(b.snapshot.partyAuthor);
  return {
    fields,
    wording,
    sources,
    status:
      attributionChanged || scopeChanged
        ? 'attribution-a-qualifier'
        : b.kind === 'correction' && fields.length === 0
          ? 'correction-editoriale'
          : sources && !wording && fields.length === 0
            ? 'source-actualisee'
            : 'modification-a-qualifier',
  };
}

export function editionChanges(previous, current) {
  if (!previous)
    return {
      status: 'archive-initiale',
      newSurveys: null,
      updatedSurveys: null,
      newProposals: null,
      revisedProposals: null,
      methodChanged: null,
    };
  const oldSurveys = new Map(previous.surveys);
  const oldProposals = new Map(previous.proposals);
  return {
    status: 'disponible',
    newSurveys: current.surveys
      .filter(([id]) => !oldSurveys.has(id))
      .map(([id]) => id),
    updatedSurveys: current.surveys
      .filter(
        ([id, fingerprint]) =>
          oldSurveys.has(id) && oldSurveys.get(id) !== fingerprint,
      )
      .map(([id]) => id),
    newProposals: current.proposals
      .filter(([id]) => !oldProposals.has(id))
      .map(([id]) => id),
    revisedProposals: current.proposals
      .filter(
        ([id, version]) =>
          oldProposals.has(id) && oldProposals.get(id) !== version,
      )
      .map(([id]) => id),
    methodChanged: previous.methodVersion !== current.methodVersion,
  };
}

/**
 * @param {{start: string, end: string, scope: string, category:string, seconds: number|null} | null} previous
 * @param {{start: string, end: string, scope: string, category:string, seconds: number|null}} current
 */
export function airtimeIncrement(previous, current) {
  if (!previous || previous.seconds === null || current.seconds === null)
    return { status: 'non-publie', seconds: null };
  if (
    previous.start !== current.start ||
    previous.end >= current.end ||
    previous.scope !== current.scope ||
    previous.category !== current.category
  )
    return { status: 'incomparable', seconds: null };
  if (previous.seconds > current.seconds)
    return { status: 'revision', seconds: null };
  return { status: 'disponible', seconds: current.seconds - previous.seconds };
}

/** @param {(number|null)[]} published @param {number|null} total */
export function airtimeShare(published, total, index) {
  if (
    total === null ||
    total <= 0 ||
    published.some((value) => value === null || value < 0) ||
    published.reduce((sum, value) => sum + (value ?? 0), 0) !== total ||
    published[index] == null
  )
    return null;
  return (100 * published[index]) / total;
}
