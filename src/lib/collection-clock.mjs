const paris = 'Europe/Paris';
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: paris });
const zone = new Intl.DateTimeFormat('en', {
  timeZone: paris,
  timeZoneName: 'longOffset',
});
const label = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: paris,
});
const grace = 2 * 60 * 60 * 1000;

export function dataCollectionCadence(id) {
  if (id === 'sondages' || id === 'arcom') return id;
  return 'quotidienne';
}

export function formatCollectionTime(instant) {
  return label.format(new Date(instant));
}

/** Scheduled times are local to Paris. Both hours are outside DST transitions. */
export function collectionClock(
  cadence,
  attempted,
  succeeded,
  now = Date.now(),
) {
  const times =
    cadence === 'sondages'
      ? [8, 18]
      : [cadence === 'editorial' ? 18 : cadence === 'arcom' ? 20 : 8];
  const midnight = Date.parse(day.format(now) + 'T00:00:00Z');
  const days =
    cadence === 'arcom'
      ? Array.from({ length: 16 }, (_, i) => i - 8).filter(
          (delta) => new Date(midnight + delta * 86_400_000).getUTCDay() === 0,
        )
      : [-1, 0, 1];
  const slots = days.flatMap((delta) =>
    times.map((hour) => {
      const nominal = midnight + (delta * 24 + hour) * 60 * 60 * 1000;
      const part = zone
        .formatToParts(nominal)
        .find(({ type }) => type === 'timeZoneName').value;
      return Date.parse(
        new Date(nominal).toISOString().slice(0, -1) +
          (part.slice(3) || '+00:00'),
      );
    }),
  );
  const previous = slots.findLast((time) => time <= now);
  const due = slots.findLast((time) => time + grace <= now);
  const next = slots.find((time) => time > now);
  const missedAttempt = !attempted || Date.parse(attempted) < due;
  const missedSuccess = !succeeded || Date.parse(succeeded) < due;
  const inGrace = now < previous + grace && Date.parse(attempted) < previous;
  return {
    evaluatedAt: new Date(now).toISOString(),
    next: new Date(next).toISOString(),
    requiredSince: new Date(due).toISOString(),
    graceEndsAt: inGrace ? new Date(previous + grace).toISOString() : null,
    missedAttempt,
    missedSuccess,
    state: missedAttempt
      ? 'tentative-en-retard'
      : missedSuccess
        ? 'succes-en-retard'
        : inGrace
          ? 'dans-la-tolerance'
          : 'a-jour',
  };
}
