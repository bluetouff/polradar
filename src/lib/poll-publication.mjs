import calendar from '../data/fenetres-sondages.json' with { type: 'json' };

const official = new Set([
  'www.legifrance.gouv.fr',
  'www.conseil-constitutionnel.fr',
  'www.commission-des-sondages.fr',
  'www.interieur.gouv.fr',
]);
function instant(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
  )
    throw Error('Horaire électoral invalide');
  const timestamp = Date.parse(value);
  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().replace('.000Z', 'Z') !== value
  )
    throw Error('Horaire électoral invalide');
  return timestamp;
}

const electionID = /^presidentielle-[0-9]{4}-[12]$/;
function officialSource(value) {
  const source = new URL(value);
  if (
    source.protocol !== 'https:' ||
    !official.has(source.hostname) ||
    source.username ||
    source.password ||
    source.port ||
    source.pathname === '/'
  )
    throw Error('Fenêtre électorale sans calendrier officiel vérifié');
}

// A provisional start protects signed archives and queued releases even if
// the operator has not yet been able to establish the last closing time.
export function pollPublicationWindows(rules) {
  if (
    !rules ||
    rules.version !== 1 ||
    !Array.isArray(rules.fenetres) ||
    !Array.isArray(rules.reprises ?? [])
  )
    throw Error('Calendrier de publication invalide');
  const resumptions = new Map();
  for (const row of rules.reprises ?? []) {
    if (!electionID.test(row.id) || resumptions.has(row.id))
      throw Error('Reprise électorale invalide');
    officialSource(row.source);
    resumptions.set(row.id, instant(row.apres));
  }
  const seen = new Set();
  const windows = rules.fenetres.map((window) => {
    const start = instant(window.debut);
    const end = instant(window.fin);
    officialSource(window.source);
    if (end <= start) throw Error('Fenêtre électorale vide');
    if (!window.repriseManuelle) return { start, end };
    if (
      !electionID.test(window.id) ||
      seen.has(window.id) ||
      end !== instant('9999-12-31T23:59:59Z')
    )
      throw Error('Fenêtre électorale conservatoire invalide');
    seen.add(window.id);
    const resumption = resumptions.get(window.id);
    if (resumption !== undefined && resumption <= start)
      throw Error('Reprise électorale antérieure au gel');
    return { start, end: resumption ?? end };
  });
  if ([...resumptions.keys()].some((id) => !seen.has(id)))
    throw Error('Reprise sans fenêtre électorale');
  return windows;
}

export function checkPollPublication(
  now = new Date(),
  rules = calendar,
  protectedMinutes = 0,
) {
  if (!(now instanceof Date) || !Number.isFinite(+now))
    throw Error('Horloge électorale invalide');
  if (
    !Number.isInteger(protectedMinutes) ||
    protectedMinutes < 0 ||
    protectedMinutes > 120
  )
    throw Error('Durée de publication invalide');
  const until = +now + protectedMinutes * 60_000;
  const windows = pollPublicationWindows(rules);
  if (windows.some(({ start, end }) => until >= start && +now < end))
    throw Error(
      'Livraison suspendue pendant la période électorale. Consulter docs/publication-sondages.md.',
    );
}
