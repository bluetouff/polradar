import { points } from './exploration.mjs';

// Le registre tranche déjà les égalités et les scores sous un seuil.
// Une ligne ne peut relier deux rangs que si chaque rang est unique.
export function podium(p) {
  if (!p?.dansFenetre) return null;
  const top = p.resultats
    .filter((s) => s.rang >= 1 && s.rang <= 3)
    .sort((a, b) => a.rang - b.rang);
  if (
    top.length !== 3 ||
    new Set(top.map((s) => s.id)).size !== 3 ||
    top.some(
      (s, i) =>
        s.rang !== i + 1 ||
        !Number.isFinite(s.score) ||
        s.sous != null ||
        s.qualifie !== (i === 0 || i === 1) ||
        (i && top[i - 1].score <= s.score),
    )
  )
    return null;
  if (
    p.resultats.some(
      (s) =>
        !top.includes(s) &&
        !(Number.isFinite(s.score)
          ? s.score < top[2].score
          : Number.isFinite(s.sous) && s.sous <= top[2].score),
    )
  )
    return null;
  return { proof: p, top, gap: points(top[2].score, top[1].score) };
}

export function switchPairs(doc) {
  const proofs = new Map(doc.preuves.map((p) => [p.id, podium(p)]));
  const pairs = [];
  for (const c of doc.comparaisons) {
    if (c.mode !== 'options' || c.etat !== 'partielle') continue;
    const a = proofs.get(c.a),
      b = proofs.get(c.b);
    if (
      !a ||
      !b ||
      ['enquete', 'debut', 'fin', 'institut'].some(
        (k) => a.proof[k] !== b.proof[k],
      ) ||
      a.top[0].id !== b.top[0].id ||
      !a.top.every((s) => b.top.some((t) => t.id === s.id))
    )
      continue;
    const changes = c.retires.length + c.ajoutes.length;
    if (!changes) continue;
    pairs.push({
      id: c.id,
      a,
      b,
      comparison: c,
      changes,
      flip: a.top[1].id !== b.top[1].id,
      url: '/radar/#bascule=' + c.id + '&edition=' + doc.sourceCommit,
    });
  }
  return pairs.sort(
    (x, y) =>
      Number(y.flip) - Number(x.flip) ||
      x.changes - y.changes ||
      y.a.proof.fin.localeCompare(x.a.proof.fin) ||
      y.a.proof.publication.localeCompare(x.a.proof.publication) ||
      x.id.localeCompare(y.id),
  );
}

// The front page may say “with / without” only if a single name
// differs and the documented survey conditions match as well.
export function singleChange(doc) {
  const pair = switchPairs(doc).find(
    ({ changes, comparison }) =>
      changes === 1 &&
      comparison.differences.every((field) => field === 'scenario'),
  );
  if (!pair) return null;
  const { retires, ajoutes } = pair.comparison;
  const sides = retires.length ? [pair.a, pair.b] : [pair.b, pair.a];
  return { sides, pivot: retires[0] ?? ajoutes[0] };
}

export function readSwitch(hash, edition, pairs) {
  if (!hash.startsWith('#bascule=')) return undefined;
  if (hash.length > 150) return null;
  const p = new URLSearchParams(hash.slice(1));
  for (const [k, v] of p)
    if (
      !['bascule', 'edition', 'inverse'].includes(k) ||
      p.getAll(k).length !== 1 ||
      !v
    )
      return null;
  const id = p.get('bascule');
  if (
    !/^reg-[0-9a-f]{24}$/.test(id) ||
    !/^[0-9a-f]{40}$/.test(p.get('edition')) ||
    (p.has('inverse') && p.get('inverse') !== '1')
  )
    return null;
  if (p.get('edition') !== edition) return { obsolete: true };
  const pair = pairs.find((row) => row.id === id);
  return pair ? { pair, inverse: p.has('inverse') } : null;
}

export const gapText = (n) =>
  n.toLocaleString('fr-FR') + (n >= 2 ? ' points' : ' point');
const percent = (n) => n.toLocaleString('fr-FR') + ' %';
const page = (url) =>
  new URLSearchParams(new URL(url).hash.slice(1)).get('page');
const surname = (name) =>
  name.includes(' ') ? name.slice(name.indexOf(' ') + 1) : name;
const french = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeZone: 'UTC',
});
const join = new Intl.ListFormat('fr-FR');

export function switchView(doc, pairs, pair, inverse = false) {
  const names = new Map(doc.candidats.map((c) => [c.id, c.nom]));
  const name = (id) => names.get(id) ?? id;
  const side = ({ proof: p, top, gap }) => ({
    proof: p,
    gap,
    margin: gapText(gap),
    page: page(p.source),
    scores: top.map((s) => ({
      id: s.id,
      name: name(s.id),
      short: surname(name(s.id)),
      value: percent(s.score),
    })),
  });
  const a = side(inverse ? pair.b : pair.a),
    b = side(inverse ? pair.a : pair.b);
  const c = pair.comparison;
  const out = inverse ? c.ajoutes : c.retires;
  const add = inverse ? c.retires : c.ajoutes;
  const delta =
    add.length === 1 && out.length === 1
      ? name(add[0]) + ' remplace ' + name(out[0])
      : [
          add.length ? 'Avec ' + join.format(add.map(name)) : '',
          out.length ? 'Sans ' + join.format(out.map(name)) : '',
        ]
          .filter(Boolean)
          .join(' · ');
  const p = a.proof;
  const terrain =
    p.institut +
    ' · Terrain du ' +
    french
      .formatRange(new Date(p.debut), new Date(p.fin))
      .replace(/\s*–\s*/u, ' au ');
  const url = pair.url + (inverse ? '&inverse=1' : '');
  const alternatives = pairs
    .filter((r) => r.a.proof === p || r.b.proof === p)
    .map((r) => {
      const reversed = r.b.proof === p;
      const other = reversed ? r.a.proof : r.b.proof;
      const removed = reversed ? r.comparison.ajoutes : r.comparison.retires;
      const added = reversed ? r.comparison.retires : r.comparison.ajoutes;
      const label =
        added.length === 1 && removed.length <= 1
          ? 'Avec ' + surname(name(added[0]))
          : !added.length && removed.length === 1
            ? 'Sans ' + surname(name(removed[0]))
            : !removed.length && added.length > 1
              ? 'Liste élargie'
              : other.liste.length +
                ' noms' +
                (page(other.source) ? ' · p. ' + page(other.source) : '');
      return {
        id: r.id,
        label,
        title: other.scenario,
        url: r.url + (reversed ? '&inverse=1' : ''),
      };
    });
  for (const opt of alternatives) {
    if (alternatives.some((o) => o !== opt && opt.label === o.label)) {
      const repeated = alternatives.filter((o) => o.label === opt.label);
      for (const other of repeated)
        other.label = other.title.replace(/^Premier tour · /, '');
    }
  }
  const left = a.scores[1].name,
    right = b.scores[1].name;
  const conclusion = pair.flip
    ? left + ' est deuxième dans la liste A, ' + right + ' dans la liste B.'
    : left + ' reste deuxième dans les deux listes.';
  const difference =
    pair.changes === 1
      ? 'Un seul nom change entre ces deux listes.'
      : pair.changes + ' noms diffèrent entre ces deux listes.';
  return {
    a,
    b,
    terrain,
    url,
    delta,
    alternatives,
    conclusion,
    detail:
      difference +
      (c.differences.some((k) => k !== 'scenario')
        ? ' Les bases ou les libellés diffèrent aussi.'
        : ''),
    minimum: pair.id === pairs[0].id,
    flip: pair.flip,
    ref: c.url + '&edition=' + doc.sourceCommit,
    limit:
      'Les traits relient les rangs de deux listes du même sondage. Ils ne mesurent pas de transferts de voix.',
  };
}
