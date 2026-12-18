import { dateSchema, publicUrlSchema } from './schema.mjs';
import { isBriefId } from './brief-illustrations.mjs';

const dayLabel = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeZone: 'Europe/Paris',
});
const maxDaily = 4;
const freshnessDays = 3;

const date = (value) => dayLabel.format(new Date(value + 'T12:00:00Z'));
const fold = (value) =>
  value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
const escapeText = (value) =>
  value.replaceAll('&', '&amp;').replace(/[\\`*_{}\[\]<>]/g, '\\$&');

function agendaFacts(item, event, source, meetings, cities, people, today) {
  const matches = meetings.get(source?.id) ?? [];
  if (
    matches.length !== 1 ||
    event.category !== 'meeting' ||
    event.dateKind !== 'publication' ||
    event.candidates.length !== 1
  )
    return { reason: 'preuve-structuree-manquante' };
  const meeting = matches[0];
  const person = people.get(meeting.candidate);
  const city = cities.get(meeting.city);
  const url = publicUrlSchema.safeParse(source.url);
  if (
    !person ||
    !city ||
    !isBriefId(person.id) ||
    !isBriefId(meeting.id) ||
    !dateSchema.safeParse(source.published).success ||
    !dateSchema.safeParse(source.checked).success ||
    !dateSchema.safeParse(meeting.date).success ||
    !url.success ||
    /[<>\s]/.test(url.data) ||
    source.url !== item.source ||
    source.published !== event.date ||
    source.checked < source.published ||
    source.checked > today ||
    source.published > today ||
    !['campagne', 'parti'].includes(source.kind) ||
    person.id !== event.candidates[0] ||
    meeting.timezone !== 'Europe/Paris'
  )
    return { reason: 'preuve-incomplete' };
  if (meeting.status !== 'annonce' || meeting.date < today)
    return {
      reason:
        meeting.status === 'annule'
          ? 'annulation'
          : 'date-passee-ou-statut-a-relire',
    };

  const h =
    meeting.time && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(meeting.time)
      ? meeting.time.replace(':', ' h ')
      : null;
  const title =
    'Un rendez-vous de ' + person.name + ' est annoncé à ' + city.name;
  const when = date(meeting.date) + (h ? ' à ' + h + ', heure de Paris' : '');
  const description = 'L’annonce situe le rendez-vous le ' + when + '.';
  const displayName = escapeText(person.name);
  const displayCity = escapeText(city.name);
  const body =
    'Un rendez-vous de [' +
    displayName +
    '](/candidats/' +
    person.id +
    '/) est annoncé à ' +
    displayCity +
    ' le ' +
    when +
    '. L’annonce est datée du ' +
    date(source.published) +
    '. [Lire l’annonce officielle](<' +
    source.url +
    '>).\n\n' +
    '[Voir l’événement dans l’agenda de Polradar](/agenda/#' +
    meeting.id +
    ').';
  return {
    key: [
      person.id,
      meeting.date,
      meeting.time ?? '',
      city.id,
      fold(meeting.venue ?? ''),
    ].join('|'),
    proof: {
      source: source.id,
      url: source.url,
      publicationSource: source.published,
      checked: source.checked,
      event: meeting.id,
      date: meeting.date,
      time: meeting.time,
      timezone: meeting.timezone,
      status: meeting.status,
    },
    title,
    description,
    body,
  };
}

export function prepareBriefDrafts({
  queued,
  events,
  sources,
  agenda,
  candidates,
  today,
  coverage,
}) {
  dateSchema.parse(today);
  const rows = new Map(events.map((row) => [row.id, row]));
  const sourceByUrl = new Map(sources.map((source) => [source.url, source]));
  const cities = new Map(agenda.cities.map((city) => [city.id, city]));
  const people = new Map(candidates.map((person) => [person.id, person]));
  const meetings = Map.groupBy(agenda.events, ({ source }) => source);
  const drafts = [];
  const deferred = [];
  const seen = new Set();
  const earliest = Date.parse(today) - freshnessDays * 86_400_000;
  const ordered = [...queued].sort(
    (a, b) =>
      (rows.get(b.id)?.date ?? '').localeCompare(rows.get(a.id)?.date ?? '') ||
      a.id.localeCompare(b.id),
  );
  for (const item of ordered) {
    const event = rows.get(item.id);
    const source = sourceByUrl.get(item.source);
    let reason;
    if (!isBriefId(item.id) || !event || !event.sources.includes(source?.id))
      reason = 'source-non-rattachee';
    else if (event.publicationBrief) reason = 'deja-publiee';
    else if (
      !dateSchema.safeParse(event.briefProposedOn).success ||
      event.briefProposedOn > today ||
      Date.parse(event.briefProposedOn) < earliest
    )
      reason = 'hors-fenetre';
    else if (coverage === 'indisponible') reason = 'collecte-indisponible';

    if (reason) {
      deferred.push({ id: item.id, reason });
      continue;
    }
    const facts = agendaFacts(
      item,
      event,
      source,
      meetings,
      cities,
      people,
      today,
    );
    reason = facts.reason;
    if (!reason && seen.has(facts.key)) reason = 'doublon';
    if (!reason && drafts.length >= maxDaily) reason = 'plafond-quotidien';
    if (reason) {
      deferred.push({ id: item.id, reason });
      continue;
    }
    seen.add(facts.key);
    const metadata = {
      title: facts.title,
      description: facts.description,
      event: event.id,
      published: today,
      draft: true,
    };
    drafts.push({
      id: item.id,
      evidence: [facts.proof],
      markdown:
        '---\n' +
        Object.entries(metadata)
          .map(([key, value]) => key + ': ' + JSON.stringify(value))
          .join('\n') +
        '\n---\n\n' +
        facts.body +
        '\n',
    });
  }
  return {
    date: today,
    status: drafts.length
      ? 'brouillons-prepares'
      : coverage === 'indisponible'
        ? 'collecte-indisponible'
        : deferred.some(
              ({ reason }) =>
                ![
                  'hors-fenetre',
                  'deja-publiee',
                  'annulation',
                  'date-passee-ou-statut-a-relire',
                ].includes(reason),
            )
          ? 'relecture-requise'
          : 'sans-nouvelle-matiere-verifiee',
    drafts,
    deferred,
  };
}
