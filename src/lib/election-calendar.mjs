export function previousVotingDay(date) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

// The release gate also runs in sparse checkouts with only the signed windows.
// Check their agreement with the public calendar before building the site.
export function checkElectionCalendar({ events, sources }, calendar) {
  const paris = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Paris',
    dateStyle: 'short',
    timeStyle: 'medium',
  });
  for (const [index, id] of ['premier-tour', 'second-tour'].entries()) {
    const round = events.find((event) => event.id === id);
    const window = calendar.fenetres.find(
      (entry) => entry.id === 'presidentielle-2027-' + (index + 1),
    );
    const announcement = sources.find((row) => row.id === round?.sources[0]);
    if (
      round?.kind !== 'announced' ||
      !round.date.startsWith('2027-') ||
      new Date(round.date).getUTCDay() !== 0 ||
      !announcement ||
      window?.repriseManuelle !== true ||
      window.annonce !== announcement.url ||
      paris.format(new Date(window.debut)) !==
        previousVotingDay(round.date) + ' 00:00:00'
    )
      throw Error('Gel des sondages incohérent avec le calendrier du ' + id);
  }
}
