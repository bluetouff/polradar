const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });

export function shiftDay(day, count) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
}

export function radarCutoff(now) {
  if (!(now instanceof Date) || !Number.isFinite(+now))
    throw Error('Horloge du Radar invalide');
  // Publication dates without a time enter after their complete Paris day.
  return shiftDay(clock.format(now), -1);
}

/** @param {{date:string, dateKind:'publication'|'evenement'|'mise-a-jour', eventDate?:string}} row */
export function chronologyDates({ date, dateKind, eventDate }) {
  return {
    date,
    dateKind,
    publicationDate: dateKind === 'publication' ? date : null,
    eventDate: eventDate ?? (dateKind === 'evenement' ? date : null),
    updatedDate: dateKind === 'mise-a-jour' ? date : null,
  };
}

/** @param {{start:string, end:string} | null} event @param {{start:string, end:string}} fieldwork */
export function temporalRelation(event, fieldwork) {
  if (!event || !event.start || !event.end || event.end < event.start)
    return 'inconnu';
  if (event.end < fieldwork.start) return 'avant';
  if (event.start > fieldwork.end) return 'apres';
  if (event.start === event.end) return 'pendant';
  return 'chevauchement';
}

/** @param {{surveyId?: string, institute:string, commissioner:string, fieldworkStart:string, fieldworkEnd:string,published:string|null, id:string}[]} polls */
export function recentTerrains(polls, asOf, days = 30) {
  /** @type {Map<string, {id:string, observationId:string,title:string,institute:string,start:string,end:string,published:string}>} */
  const latest = new Map();
  const start = shiftDay(asOf, 1 - days);
  for (const poll of [...polls].sort((a, b) => a.id.localeCompare(b.id))) {
    if (
      !poll.surveyId ||
      !poll.published ||
      poll.published > asOf ||
      poll.fieldworkStart > poll.fieldworkEnd ||
      poll.fieldworkEnd > poll.published ||
      poll.fieldworkEnd < start
    )
      continue;
    if (!latest.has(poll.surveyId))
      latest.set(poll.surveyId, {
        id: poll.surveyId,
        observationId: poll.id,
        title: poll.institute + ' · ' + poll.commissioner,
        institute: poll.institute,
        start: poll.fieldworkStart,
        end: poll.fieldworkEnd,
        published: poll.published,
      });
  }
  return [...latest.values()].sort(
    (a, b) => b.end.localeCompare(a.end) || a.id.localeCompare(b.id),
  );
}
