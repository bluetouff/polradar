import { dateSchema, publicUrlSchema } from './schema.mjs';
import { isBriefId } from './brief-illustrations.mjs';
import { decisionLabel } from './legislative-votes.mjs';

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
    evidence: [
      {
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
    ],
    title,
    description,
    body,
  };
}

function voteFacts(event, ballotsByUrl, sourceById, today) {
  const proofs = event.sources.flatMap((id) => {
    const source = sourceById.get(id);
    const ballot = source && ballotsByUrl.get(source.url);
    if (!ballot) return [];
    return [{ source, ballot }];
  });
  const result = [];
  for (const { source, ballot } of proofs) {
    if (
      source.kind !== 'institution' ||
      ballot.date !== event.date ||
      event.dateKind !== 'evenement' ||
      ballot.date > today ||
      !['assemblee', 'senat'].includes(ballot.chamber) ||
      !source.checked ||
      source.checked < ballot.date ||
      source.checked > today ||
      !publicUrlSchema.safeParse(ballot.source.url).success ||
      /[<>\s]/.test(ballot.source.url)
    )
      return { reason: 'preuve-incomplete' };
    const tally = ballot.tally;
    const censure = ballot.kind === 'motion-censure';
    if (
      (censure
        ? tally.for !== tally.expressed ||
          tally.for !== tally.voters ||
          tally.against !== null ||
          tally.abstained !== null
        : tally.against === null ||
          tally.abstained === null ||
          tally.for + tally.against !== tally.expressed ||
          tally.expressed + tally.abstained !== tally.voters) ||
      (tally.majority !== null &&
        tally.for >= tally.majority !== (ballot.decision === 'adopte'))
    )
      return { reason: 'decompte-incoherent' };
    const chamber =
      ballot.chamber === 'senat' ? 'au Sénat' : 'à l’Assemblée nationale';
    const prefix =
      decisionLabel(ballot) + ' ' + chamber + ' le ' + date(ballot.date);
    const votes = censure
      ? tally.for + ' voix en faveur de la motion'
      : tally.for +
        ' voix pour, ' +
        tally.against +
        ' contre et ' +
        tally.abstained +
        (tally.abstained === 1 ? ' abstention' : ' abstentions');
    const body =
      '**' +
      escapeText(ballot.shortTitle) +
      '**. ' +
      prefix +
      ' avec ' +
      votes +
      '. [Scrutin officiel n° ' +
      ballot.number +
      '](<' +
      ballot.source.url +
      '>).';
    result.push({
      id: ballot.id,
      topic: ballot.shortTitle.includes(',')
        ? ballot.shortTitle.split(',')[0].trim()
        : null,
      kind: ballot.kind,
      decision: ballot.decision,
      title: ballot.shortTitle + ' · ' + decisionLabel(ballot),
      description: prefix + '.',
      body,
      proof: {
        source: source.id,
        url: ballot.source.url,
        checked: ballot.source.checkedAt,
        event: ballot.id,
        date: ballot.date,
        status: ballot.decision,
        sha256: ballot.source.sha256,
      },
    });
  }
  if (!result.length) return { reason: 'preuve-structuree-manquante' };
  const topics = result.map(({ topic }) => topic);
  const sameTitle = topics[0] && topics.every((topic) => topic === topics[0]);
  const adoptedArticles = result.every(
    ({ kind, decision }) => kind === 'article' && decision === 'adopte',
  );
  const title =
    result.length === 1
      ? result[0].title
      : sameTitle && adoptedArticles
        ? topics[0] + ' · ' + result.length + ' articles adoptés'
        : result.length + ' scrutins du ' + date(event.date);
  const description =
    result.length === 1
      ? result[0].description
      : result.length +
        ' scrutins documentés avec leur résultat et le relevé officiel.';
  return {
    key:
      'votes:' +
      result
        .map(({ id }) => id)
        .sort()
        .join('|'),
    evidence: result.map(({ proof }) => proof),
    title,
    description,
    body: result.map(({ body }) => body).join('\n\n'),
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
  ballots = [],
  existingEvents = new Set(),
}) {
  dateSchema.parse(today);
  const rows = new Map(events.map((row) => [row.id, row]));
  const sourceByUrl = new Map(sources.map((source) => [source.url, source]));
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const ballotsByUrl = new Map(
    ballots.map((ballot) => [ballot.source.url, ballot]),
  );
  const cities = new Map(agenda.cities.map((city) => [city.id, city]));
  const people = new Map(candidates.map((person) => [person.id, person]));
  const meetings = Map.groupBy(agenda.events, ({ source }) => source);
  const drafts = [];
  const deferred = [];
  const seen = new Set();
  const earliest = Date.parse(today) - freshnessDays * 86_400_000;
  const voteEvents = events.flatMap((event) =>
    event.dateKind === 'evenement' &&
    Date.parse(event.date) >= earliest &&
    event.date <= today &&
    event.sources.some((id) => ballotsByUrl.has(sourceById.get(id)?.url))
      ? [{ id: event.id, vote: true }]
      : [],
  );
  const ordered = [...queued, ...voteEvents].sort(
    (a, b) =>
      (rows.get(b.id)?.date ?? '').localeCompare(rows.get(a.id)?.date ?? '') ||
      a.id.localeCompare(b.id),
  );
  for (const item of ordered) {
    const event = rows.get(item.id);
    const source = sourceByUrl.get(item.source);
    let reason;
    if (
      !isBriefId(item.id) ||
      !event ||
      (!item.vote && !event.sources.includes(source?.id))
    )
      reason = 'source-non-rattachee';
    else if (event.publicationBrief || existingEvents.has(event.id))
      reason = 'deja-publiee';
    else if (
      !item.vote &&
      (!dateSchema.safeParse(event.briefProposedOn).success ||
        event.briefProposedOn > today ||
        Date.parse(event.briefProposedOn) < earliest)
    )
      reason = 'hors-fenetre';
    else if (!item.vote && coverage === 'indisponible')
      reason = 'collecte-indisponible';

    if (reason) {
      deferred.push({ id: item.id, reason });
      continue;
    }
    const facts = item.vote
      ? voteFacts(event, ballotsByUrl, sourceById, today)
      : agendaFacts(item, event, source, meetings, cities, people, today);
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
      evidence: facts.evidence,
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
