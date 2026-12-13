import { combined, scoreOf } from './exploration.mjs';
import { verifyClaim } from './paths.mjs';
import { shiftDay } from './time.mjs';
import { stableId } from './polls.mjs';
import { followSignals } from './path-data.mjs';
import {
  causes,
  claimTitles,
  day,
  days,
  historyCounts,
  position,
  score,
  states,
  verdicts,
} from './duree.mjs';

const key = (theme, cle) => ({ id: stableId('evo', [theme, cle]), theme, cle });
const lastPublication = (rows, ids) =>
  ids
    .map((id) => rows.get(id).published)
    .sort()
    .at(-1);

// Evaluate the very first subsequent publication, including inconclusive ones.
// Reuse the full series' grades (unchanged baseline), never a later best case.
function follow(data, signals, rows, methods, facts) {
  const movements = signals.filter(
    (s) =>
      s.date <= data.asOf &&
      ['entree', 'sortie', 'ordre', 'variation'].includes(s.kind),
  );
  const outcomes = followSignals(
    { ...data, rows: [...rows.values()] },
    movements,
  );
  return movements.map((s, i) => {
    const candidat = s.people[0];
    const { steps, age } = outcomes[i];
    const { id, theme, cle } = key('duree', s.id);
    const preuves = [...s.rows, ...steps.flatMap((step) => step.rows)];
    const origine = methods.get(preuves[0]);
    if (
      !origine?.leadScope ||
      !origine.leadBasis ||
      preuves.some((ref) => {
        const method = methods.get(ref);
        return (
          !rows.has(ref) ||
          !method ||
          method.leadScope !== origine.leadScope ||
          method.leadBasis !== origine.leadBasis
        );
      })
    )
      throw Error('Série sans périmètre commun');
    const vagues = preuves.map((ref, index) => {
      const r = rows.get(ref);
      const result = scoreOf(r, candidat);
      const next = steps[index - 2];
      return {
        test: ref,
        score: result.value,
        rang: result.rank,
        parmiDeux: result.topTwo,
        ...(next ? { etat: next.status, delai: next.days } : {}),
      };
    });
    const first = steps[0];
    const etat = first?.status ?? 'isole';
    const detail = vagues
      .slice(2)
      .map(
        (w, j) =>
          day(steps[j].date) +
          ' (+' +
          days(w.delai) +
          ') · ' +
          states[w.etat] +
          ' · ' +
          position(w) +
          ' à ' +
          score(w.score),
      );
    const suites = first
      ? detail.join('. ') + '.'
      : 'Aucune nouvelle vague comparable au ' + day(data.asOf) + '.';
    facts.push({
      id,
      theme,
      cle,
      etat,
      candidats: [candidat],
      date: lastPublication(rows, preuves),
      preuves,
      titre:
        s.headline + ' · ' + day(s.date) + ' · ' + rows.get(preuves[1]).title,
      constat: s.detail + '. ' + suites,
      limite:
        'État à la première vague suivante. Les délais séparent les publications. Même institut, liste et méthode. Les résultats entre deux enquêtes restent inconnus.',
    });
    return {
      id,
      signal: s.id,
      candidat,
      type: s.kind,
      date: s.date,
      etat,
      age,
      vagues,
    };
  });
}

// A mixed/unknown snapshot alone does not determine all three statements.
// Reuse the verifier on every publication or expiry day, once per date.
// The examples never replace the full population in the computation.
function history({ asOf }, person, rows, facts) {
  const candidat = person.id;
  const observations = [...rows.values()].filter((r) => scoreOf(r, candidat));
  const events = new Map();
  function add(date, type, id) {
    if (date > asOf) return;
    if (!events.has(date)) events.set(date, { added: [], removed: [] });
    events.get(date)[type].push(id);
  }
  for (const row of observations) {
    const fin = shiftDay(row.end, 30);
    if (row.published >= fin) continue;
    add(row.published, 'added', row.id);
    add(fin, 'removed', row.id);
  }
  const changes = [];
  const active = new Map();
  const previous = new Map();
  for (const date of [...events.keys()].sort()) {
    const { added, removed } = events.get(date);
    for (const id of removed) active.delete(id);
    for (const id of added) active.set(id, rows.get(id));
    const cause = !added.length
      ? 'expiration'
      : !removed.length
        ? 'publication'
        : 'mixte';
    const tests = [...active.values()];
    for (const frequence of Object.keys(claimTitles)) {
      const { verdict, yes, no, unknown } = verifyClaim(
        tests,
        candidat,
        frequence,
      );
      const etat = !tests.length
        ? 'absent'
        : { verified: 'verifie', refuted: 'contredit', unknown: 'indetermine' }[
            verdict
          ];
      if (etat === (previous.get(frequence) ?? 'absent')) continue;
      previous.set(frequence, etat);
      const { id, theme, cle } = key(
        'historique',
        [candidat, frequence, date].join(':'),
      );
      const counts = {
        oui: yes.length,
        non: no.length,
        indetermines: unknown.length,
      };
      const decisive = frequence === 'toujours' ? false : true;
      const expired =
        removed.find(
          (r) => scoreOf(rows.get(r), candidat).topTwo === decisive,
        ) ??
        removed.find((r) => scoreOf(rows.get(r), candidat).topTwo == null) ??
        removed[0];
      const preuves = [
        ...new Set(
          [
            (decisive ? yes : no).at(-1),
            unknown.at(-1),
            tests.at(-1)?.id,
            expired,
          ].filter(Boolean),
        ),
      ];
      facts.push({
        id,
        theme,
        cle,
        etat,
        candidats: [candidat],
        date: lastPublication(rows, preuves),
        observation: date,
        frequence,
        preuves,
        titre: person.name + ' · ' + claimTitles[frequence],
        constat:
          day(date) +
          ' · ' +
          verdicts[etat] +
          '. ' +
          historyCounts(counts) +
          '. ' +
          causes[cause] +
          '.',
        limite:
          'Premier tour reconstitué sur 30 jours par fin de terrain. Les sources citées sont des exemples.',
      });
      changes.push({
        id,
        candidat,
        frequence,
        date,
        etat,
        cause,
        ...counts,
        preuves,
      });
    }
  }
  return changes;
}

export function buildDuree(data, feed, methods) {
  if (data.asOf !== feed.asOf || data.sourceCommit !== feed.sourceCommit)
    throw Error('Éditions incompatibles');
  const facts = [];
  const rows = new Map(
    data.rows
      .filter(
        (r) =>
          r.round === 'premier' &&
          r.start <= r.end &&
          r.end <= r.published &&
          r.published <= data.asOf,
      )
      .map((r) => [r.id, r]),
  );
  const known = new Set(
    [...rows.values()].flatMap((r) => r.results.map((s) => s.id)),
  );
  const people = data.people.filter(
    (p) => p.id !== combined && known.has(p.id),
  );
  const signaux = follow(data, feed.signals, rows, methods, facts);
  const historique = people.flatMap((p) => history(data, p, rows, facts));
  const used = new Set(facts.flatMap((f) => f.preuves));
  const preuves = [...used].map((id) => {
    const row = rows.get(id);
    return {
      id,
      institut: row.institute,
      debut: row.start,
      fin: row.end,
      publication: row.published,
      source: row.source,
      url: row.url,
      titre: row.title,
    };
  });
  const featured =
    signaux.find(
      (s) => ['entree', 'sortie'].includes(s.type) && s.etat !== 'isole',
    ) ??
    signaux.find((s) => s.etat !== 'isole') ??
    signaux[0];
  const doc = {
    version: 1,
    methodVersion: 'suite-premier-tour-v1',
    sourceCommit: data.sourceCommit,
    asOf: data.asOf,
    defaut: featured?.candidat ?? people[0]?.id,
    selection: featured?.id,
    candidats: people.map((p) => ({ id: p.id, nom: p.name })),
    signaux,
    historique,
    preuves,
  };
  if (Buffer.byteLength(JSON.stringify(doc)) > 2 * 1024 * 1024)
    throw Error('Suivi du premier tour au-delà de 2 Mio');
  return { facts, doc };
}
