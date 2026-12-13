import { combined, scoreOf, points } from './exploration.mjs';
import { periodStart } from './signal-model.mjs';
import { verifyClaim } from './paths.mjs';

export const frequences = {
  constat: 'Dans quelles listes ?',
  toujours: 'Toujours',
  parfois: 'Au moins une fois',
  jamais: 'Jamais',
};
export const verdicts = {
  verifie: 'Vérifié',
  contredit: 'Contredit',
  partiel: 'Partiellement vérifié',
  indetermine: 'Indéterminé',
};
export const fenetres = [7, 30, 90];
export const periodesProgression = [7, 21, 30, 90];
export const candidats = (people) => people.filter((p) => p.id !== combined);
const normalise = (text) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[-‐‑]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Consume the entire sentence. A qualifier, location, negation or time window
// outside the supported grammar must never turn into a different assertion.
export function analyserPhrase(text, people) {
  if (typeof text !== 'string' || text.length > 220) return null;
  let input = normalise(text)
    .replace(/[.?!]$/, '')
    .trim()
    .replace(/^est ce que /, '');
  const window = input.match(
    / (?:sur(?: les)?|ces|depuis(?: les)?|dans les) (?:(7|21|30|90)(?: derniers)? jours|(?:3|trois)(?: dernieres)? semaines)$/,
  );
  const jours = window ? Number(window[1] ?? 21) : 30;
  if (
    window &&
    window[0].startsWith(' dans les') &&
    !window[0].includes('dernier')
  )
    return null;
  if (window) input = input.slice(0, -window[0].length);
  const noms = new Map();
  for (const { id, name } of candidats(people)) {
    const full = normalise(name);
    const surname = normalise(name.split(' ').slice(1).join(' '));
    for (const n of [full, surname])
      if (n) noms.set(n, noms.has(n) && noms.get(n) !== id ? null : id);
  }
  const progression =
    input.match(/^(.+) (?:progresse(?: t (?:il|elle))?|(?:est )?en hausse)$/) ??
    input.match(
      /^le score (?:de |d')(.+) progresse t il entre les vagues comparables$/,
    );
  if (progression) {
    const candidat = noms.get(progression[1]);
    return candidat ? { lecture: 'progression', candidat, jours } : null;
  }
  if (!fenetres.includes(jours)) return null;
  if (
    /^(?:(?:tous )?les instituts (?:donnent|placent)(?: ils)? (?:le meme candidat|la meme personne) (?:deuxieme|second|en (?:deuxieme|seconde) (?:place|position))|meme deuxieme pour tous les instituts)$/.test(
      input,
    )
  )
    return { lecture: 'deuxieme', jours };
  const condition = input.match(
    /,? (?:(?:lorsque|quand|si) (.+) est (absente?|presente?)|(avec|sans) (.+))$/,
  );
  const pivot = condition && noms.get(condition[1] ?? condition[4]);
  if (condition && !pivot) return null;
  const presence =
    condition &&
    (condition[3] ?? (condition[2].startsWith('absent') ? 'sans' : 'avec'));
  if (condition) input = input.slice(0, -condition[0].length);
  const matches = [];
  for (const [nom, candidat] of noms) {
    if (!candidat || !input.startsWith(nom + ' ')) continue;
    let reste = input.slice(nom.length + 1);
    if (
      /^(?:toujours|systematiquement|parfois|au moins une fois|devant|dans les|parmi les|qualifiee?) /.test(
        reste,
      )
    )
      reste = 'est ' + reste;
    const predicate = reste.match(
      /^(est|figure|n'est|ne figure)(?: (?:il|elle))? (?:(toujours|systematiquement|parfois|au moins une fois|jamais) )?(.+)$/,
    );
    if (!predicate) continue;
    const [, verbe, quantificateur, complement] = predicate;
    if (verbe.startsWith('n') !== (quantificateur === 'jamais')) continue;
    const suffix = complement.match(
      / dans (toutes les (?:listes|hypotheses|configurations)|au moins une (?:liste|hypothese|configuration))(?: testees?| recentes?)?$/,
    );
    if (suffix && quantificateur) continue;
    const objet = suffix ? complement.slice(0, -suffix[0].length) : complement;
    const freq = suffix
      ? suffix[1].startsWith('toutes')
        ? 'toujours'
        : 'parfois'
      : quantificateur;
    const frequence = !freq
      ? 'constat'
      : freq === 'systematiquement'
        ? 'toujours'
        : freq === 'au moins une fois'
          ? 'parfois'
          : freq;
    if (
      /^(?:qualifiee?(?: (?:au|pour le) (?:second|deuxieme|2e) tour)?|(?:dans|parmi) les (?:deux|2) premiers)$/.test(
        objet,
      )
    ) {
      if (candidat !== pivot)
        matches.push({
          candidat,
          frequence,
          jours,
          ...(pivot ? { pivot, presence } : {}),
        });
    } else if (!pivot && objet.startsWith('devant ')) {
      const adversaire = noms.get(objet.slice(7));
      if (adversaire && adversaire !== candidat)
        matches.push({ candidat, adversaire, frequence, jours });
    }
  }
  return matches.length === 1 ? matches[0] : null;
}

export function lireSelection(hash, people) {
  if (!hash || hash.length > 500) return null;
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const lecture = p.get('lecture');
  const keys = [
    'jours',
    'edition',
    ...(lecture !== null
      ? ['lecture', ...(lecture === 'progression' ? ['candidat'] : [])]
      : ['candidat', 'adversaire', 'frequence', 'pivot', 'presence']),
  ];
  for (const k of p.keys())
    if (!keys.includes(k) || p.getAll(k).length !== 1) return null;
  const candidat = p.get('candidat'),
    adversaire = p.get('adversaire'),
    frequence = p.get('frequence') ?? 'constat';
  const jours = p.get('jours') ?? '30',
    edition = p.get('edition');
  const known = (id) => candidats(people).some((x) => x.id === id);
  if (edition !== null && !/^[a-f0-9]{40}$/.test(edition)) return null;
  if (lecture !== null) {
    if (lecture === 'progression' ? !known(candidat) : lecture !== 'deuxieme')
      return null;
    const periods = lecture === 'progression' ? periodesProgression : fenetres;
    if (!periods.some((n) => String(n) === jours)) return null;
    return {
      lecture,
      ...(candidat ? { candidat } : {}),
      jours: Number(jours),
      ...(edition ? { edition } : {}),
    };
  }
  const pivot = p.get('pivot'),
    presence = p.get('presence');
  if (
    !known(candidat) ||
    (adversaire !== null && (!known(adversaire) || adversaire === candidat)) ||
    !Object.hasOwn(frequences, frequence) ||
    !fenetres.some((n) => String(n) === jours) ||
    ((pivot !== null || presence !== null) &&
      (!known(pivot) ||
        pivot === candidat ||
        adversaire !== null ||
        !['avec', 'sans'].includes(presence)))
  )
    return null;
  return {
    candidat,
    ...(adversaire ? { adversaire } : {}),
    frequence,
    jours: Number(jours),
    ...(pivot ? { pivot, presence } : {}),
    ...(edition ? { edition } : {}),
  };
}

export function lienAffirmation(q) {
  const {
    candidat,
    adversaire,
    frequence,
    jours,
    edition,
    lecture,
    pivot,
    presence,
  } = q;
  return (
    '/radar/verifier/#' +
    new URLSearchParams({
      ...(lecture ? { lecture } : {}),
      ...(candidat ? { candidat } : {}),
      ...(adversaire ? { adversaire } : {}),
      ...(frequence ? { frequence } : {}),
      jours,
      ...(pivot ? { pivot } : {}),
      ...(presence ? { presence } : {}),
      ...(edition ? { edition } : {}),
    })
  );
}

export function libelleAffirmation(
  { candidat, adversaire, frequence, pivot, presence, lecture },
  people,
) {
  const name = (id) => people.find((p) => p.id === id).name;
  if (lecture === 'progression')
    return (
      'Le score ' +
      (/^[aeiouy]/.test(normalise(name(candidat))) ? 'd’' : 'de ') +
      name(candidat) +
      ' progresse-t-il entre les vagues comparables ?'
    );
  if (lecture === 'deuxieme')
    return 'Les instituts placent-ils la même personne en deuxième position ?';
  const freq = {
    constat: 'est',
    toujours: 'est toujours',
    parfois: 'est au moins une fois',
    jamais: 'n’est jamais',
  }[frequence];
  return (
    name(candidat) +
    ' ' +
    freq +
    ' ' +
    (adversaire ? 'devant ' + name(adversaire) : 'dans les deux premiers') +
    (pivot ? ' ' + presence + ' ' + name(pivot) + ' ?' : '')
  );
}

const ordre = (a, b) =>
  b.end.localeCompare(a.end) ||
  b.published.localeCompare(a.published) ||
  (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
// À écart identique, conserver la première observation dans l'ordre de lecture.
function bornes(resultats) {
  const ecarts = { connus: 0, egalites: 0, minimum: null, maximum: null };
  for (const { id, ecart, institut, fin, source, url } of resultats) {
    if (ecart == null) continue;
    ecarts.connus++;
    if (ecart === 0) ecarts.egalites++;
    const piece = { id, points: ecart, institut, fin, source, url };
    if (!ecarts.minimum || ecart < ecarts.minimum.points)
      ecarts.minimum = piece;
    if (!ecarts.maximum || ecart > ecarts.maximum.points)
      ecarts.maximum = piece;
  }
  return ecarts;
}

export function verifierAffirmation(data, selection) {
  const s = lireSelection(
    lienAffirmation(selection).split('#')[1],
    data.people,
  );
  if (!s || s.lecture || (s.edition && data.sourceCommit !== s.edition))
    throw Error('Sélection ou édition non disponible');
  const { candidat, adversaire, frequence, jours, pivot, presence } = s;
  const debut = periodStart(data.asOf, jours);
  const scope = data.rows.filter(
    (r) =>
      r.round === 'premier' &&
      r.end >= debut &&
      r.end <= data.asOf &&
      r.published <= data.asOf,
  );
  const resultats = [];
  const retenues = [];
  const excluded = [];
  for (const r of scope.sort(ordre)) {
    const a = scoreOf(r, candidat),
      b = adversaire ? scoreOf(r, adversaire) : null;
    if (
      !a ||
      (adversaire && !b) ||
      (pivot &&
        ((['lepen', 'bardella'].includes(pivot) && scoreOf(r, combined)) ||
          Boolean(scoreOf(r, pivot)) !== (presence === 'avec')))
    ) {
      excluded.push(r.id);
      continue;
    }
    retenues.push(r);
    const ecart =
      b &&
      a.value != null &&
      b.value != null &&
      a.below == null &&
      b.below == null
        ? points(b.value, a.value)
        : null;
    const ok = b ? (ecart == null ? null : ecart > 0) : a.topTwo;
    resultats.push({
      id: r.id,
      enquete: r.survey,
      institut: r.institute,
      debut: r.start,
      fin: r.end,
      publication: r.published,
      etat: ok == null ? 'indetermine' : ok ? 'oui' : 'non',
      source: r.source,
      notice: r.notice,
      url: r.url,
      liste: r.results.map((x) => x.id),
      a,
      ...(b ? { b, ecart } : {}),
    });
  }
  const total = resultats.length;
  const oui = resultats.filter((r) => r.etat === 'oui').length;
  const non = resultats.filter((r) => r.etat === 'non').length;
  const indetermines = total - oui - non;
  let verdict;
  if (frequence === 'constat') {
    verdict =
      oui && non
        ? 'partiel'
        : !total || indetermines
          ? 'indetermine'
          : oui
            ? 'verifie'
            : 'contredit';
  } else if (!adversaire) {
    const value = verifyClaim(retenues, candidat, frequence).verdict;
    verdict = {
      verified: 'verifie',
      refuted: 'contredit',
      unknown: 'indetermine',
    }[value];
  } else if (frequence === 'toujours' ? non : oui) {
    verdict = frequence === 'parfois' ? 'verifie' : 'contredit';
  } else {
    verdict =
      !total || indetermines
        ? 'indetermine'
        : frequence === 'parfois'
          ? 'contredit'
          : 'verifie';
  }
  const enquetes = new Set(resultats.map((r) => r.enquete)).size;
  const motif = !total
    ? 'Aucune liste publiée ne réunit les candidatures demandées dans cette période.'
    : verdict === 'indetermine'
      ? 'Une ou plusieurs listes ne permettent pas de trancher le classement demandé.'
      : '';
  return {
    methode: 'affirmation-v1',
    arret: data.asOf,
    total,
    resume: {
      candidat,
      adversaire: adversaire ?? '',
      frequence,
      ...(pivot ? { pivot, presence } : {}),
      jours,
      debut,
      verdict,
      oui,
      non,
      indetermines,
      enquetes,
      ...(adversaire ? { ecarts: bornes(resultats) } : {}),
      ...(motif ? { motif } : {}),
    },
    resultats,
    excluded,
  };
}
