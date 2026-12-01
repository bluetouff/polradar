const paris = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
export const followDay = (timestamp) => paris.format(timestamp);
/** @param {number} now @param {number} hours @param {number | null} since */
export function followWindow(now, hours, since = null) {
  const earliest = now - hours * 3600000;
  const usesVisit = since !== null && since >= earliest && since <= now;
  const start = usesVisit ? since : earliest;
  return {
    start,
    now,
    first: followDay(start),
    last: followDay(now),
    usesVisit,
  };
}
export function withinWindow(row, period) {
  if (!row.at)
    return (
      (period.usesVisit ? row.day >= period.first : row.day > period.first) &&
      row.day <= period.last
    );
  const stamp = Date.parse(row.at);
  return (
    (period.usesVisit ? stamp > period.start : stamp >= period.start) &&
    stamp <= period.now
  );
}
export function sharedChange(hash, dates) {
  const raw = new URLSearchParams(hash.replace(/^#/, '')).get('changement');
  if (raw === null) return null;
  const parts = /^(\d{4}-\d{2}-\d{2}):([a-z0-9-]{1,220})$/.exec(raw);
  return parts && dates.includes(parts[1])
    ? { day: parts[1], id: parts[2] }
    : { day: null, id: null };
}
