import type { MatchData } from './poll-match';
import { points } from './radar/graphics.mjs';
type Group = MatchData['groups'][number];
export type Match = Group['matches'][number];
const signed = new Intl.NumberFormat('en-GB', {
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});

export function matchView(
  group: Group,
  match: Match,
  reverse: boolean,
  limit: number,
  en: boolean,
) {
  const t = (fr: string, eng: string) => (en ? eng : fr);
  const rows = match.rows.map((row) => {
    const delta = row.delta === null ? null : reverse ? -row.delta : row.delta;
    const width = delta === null ? 0 : (Math.abs(delta) * 50) / limit;
    return {
      name: row.name,
      id: row.id,
      a: reverse ? row.b : row.a,
      b: reverse ? row.a : row.b,
      delta,
      gap:
        delta === null
          ? t('Non calculable', 'Unavailable')
          : en
            ? signed.format(delta).replace('-', '−') + ' pp'
            : points(delta),
      width,
      x: delta !== null && delta < 0 ? 50 - width : 50,
      muted:
        delta !== null &&
        (delta === 0 ||
          (match.threshold !== null && Math.abs(delta) <= match.threshold)),
    };
  });
  const common = rows.filter((r) => r.a !== null && r.b !== null);
  const lists = ([0, 1] as const).map((index) => {
    const side = index === 0 ? 'a' : 'b';
    const other = index === 0 ? 'b' : 'a';
    const option = group.options[match[reverse ? other : side]];
    const only = rows
      .filter((r) => r[other] === null && r[side] !== null)
      .sort((a, b) => option.ranked.indexOf(a.id) - option.ranked.indexOf(b.id))
      .map((r) => ({ name: r.name, score: r[side]! }));
    const examples = only.slice(0, 2).map((r) => r.name);
    const title =
      option.expanded && examples.length
        ? t('Avec notamment ', 'Including ') + examples.join(t(' et ', ' and '))
        : option.title;
    return {
      ...option,
      title,
      only,
      letter: side.toUpperCase(),
      countLabel: option.count + t(' noms', ' candidates'),
      sourceLabel: t('Résultats p. ', 'Results p. ') + option.page + ' ↗',
    };
  });
  const changes = lists
    .filter((l) => l.only.length)
    .map((l) => {
      const n = l.only.length;
      return (
        (n === 1 ? l.only[0].name : n + t(' noms', ' candidates')) +
        t(' uniquement en ', ' only on ') +
        l.letter
      );
    })
    .join(' · ');
  return { lists, common, changes };
}
