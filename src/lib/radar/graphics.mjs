const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat('fr-FR', {
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

export const percent = (value) => decimal.format(value) + ' %';
export const points = (value) => signed.format(value).replace('-', '−') + ' pt';

export function reading(value, status, threshold) {
  if (value !== null) return percent(value);
  if (status === 'non-teste') return 'Non testé';
  return threshold === null ? 'Non publié' : '< ' + percent(threshold);
}

export function comparisonScale(pairs) {
  const maximum = Math.max(
    0,
    ...pairs.flatMap(({ results }) =>
      results.flatMap(({ a, b }) => [a ?? 0, b ?? 0]),
    ),
  );
  // The domain is fixed across all pairs of this edition and its exports.
  return Math.max(20, Math.ceil(maximum / 10) * 10);
}

export function orderedPairRows(rows) {
  return [...rows].sort(
    (a, b) =>
      Math.max(b.a ?? -1, b.b ?? -1) - Math.max(a.a ?? -1, a.b ?? -1) ||
      a.name.localeCompare(b.name, 'fr'),
  );
}

export const seriesPlot = { left: 54, right: 326, top: 29, bottom: 127 };

/** @param {{end: string, value: number}[]} observations */
export function seriesFrame(observations) {
  if (observations.length < 2) return null;
  const days = observations.map(({ end }) => Date.parse(end));
  const from = Math.min(...days);
  const until = Math.max(...days);
  if (from === until) return null;

  const values = observations.map(({ value }) => value);
  const low = Math.floor(Math.min(...values) / 5) * 5;
  const high = Math.ceil(Math.max(...values) / 5) * 5;
  const max = Math.min(100, Math.max(low + 10, high));
  const min = Math.min(low, max - 10);
  const marks = values.map((value, index) => ({
    x:
      seriesPlot.left +
      ((seriesPlot.right - seriesPlot.left) * (days[index] - from)) /
        (until - from),
    y:
      seriesPlot.bottom -
      ((seriesPlot.bottom - seriesPlot.top) * (value - min)) / (max - min),
  }));
  return { from, until, min, max, marks };
}

const civilDay = 86_400_000;
const timelineDate = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
});
export const shortTimelineDate = (day) => timelineDate.format(new Date(day));

export function chronologyDateLabel(kind, language = 'fr') {
  if (language === 'en') {
    if (kind === 'publication') return 'Document published';
    if (kind === 'mise-a-jour') return 'Document updated';
    return kind === 'evenement' ? 'Event' : 'Campaign date';
  }
  if (kind === 'publication') return 'Publication du document';
  if (kind === 'mise-a-jour') return 'Mise à jour';
  return kind === 'evenement' ? 'Événement' : 'Repère de campagne';
}

/**
 * @param {{start: string, end: string, published: string}} terrain
 * @param {{date: string, dateKind?: string}} [event]
 */
export function chronologyFrame(terrain, event) {
  const dates = [terrain.start, terrain.end, terrain.published];
  if (event) dates.push(event.date);
  const days = dates.map((date) => Date.parse(date));
  const min = Math.min(...days) - civilDay;
  const max = Math.max(...days) + civilDay;
  const position = (date) =>
    12 + (296 * (Date.parse(date) - min)) / (max - min);
  const day = (value) => new Date(value).toISOString().slice(0, 10);
  return {
    from: day(min),
    until: day(max),
    begin: position(terrain.start),
    finish: position(terrain.end),
    publication: position(terrain.published),
    event: event ? position(event.date) : null,
    relation: chronologyRelation(terrain, event),
  };
}

/** @param {{start: string, end: string, published: string}} terrain
 * @param {{date: string, dateKind?: string}} [event]
 * @param {'en'|'fr'} [language] */
export function chronologyRelation(terrain, event, language = 'fr') {
  const t = (fr, en) => (language === 'en' ? en : fr);
  if (!event) return '';
  if (event.dateKind === 'mise-a-jour')
    return t('Date de mise à jour', 'Date of the update');
  if (event.date < terrain.start)
    return t('Avant les entretiens', 'Before fieldwork');
  if (event.date === terrain.end) {
    return event.date === terrain.published
      ? t(
          'Dernier jour des entretiens et jour de la publication',
          'Last day of fieldwork and date of publication',
        )
      : t('Dernier jour des entretiens', 'Last day of fieldwork');
  }
  if (event.date < terrain.end)
    return t('Pendant les entretiens', 'During fieldwork');
  if (event.date < terrain.published)
    return t(
      'Après les entretiens, avant la publication',
      'After fieldwork and before publication',
    );
  if (event.date === terrain.published)
    return t('Jour de la publication', 'Publication date');
  return t('Après la publication', 'After publication');
}
