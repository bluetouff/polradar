import { escapeHtml } from '../escape-html.mjs';
import { creditStudioGraphic } from '../studio-rights';
import { publicationCode } from '../chart-publication';
import { explorer } from './explorer-data';
import { englishExplorer } from './english-explorer';
import { pathData } from './path-index';
import { scoreOf } from './exploration.mjs';

export function pathGraphics(language: 'fr' | 'en') {
  const en = language === 'en';
  const t = (fr: string, english: string) => (en ? english : fr);
  const base = t('/radar/parcours/', '/en/radar/paths/');
  const data = en ? englishExplorer : explorer;
  const names = new Map(data.people.map((p) => [p.id, p.name]));
  const fmt = (n: number) => n.toLocaleString(t('fr-FR', 'en-GB'));
  const pct = (n: number) => fmt(n) + t(' %', '%');
  return pathData.graphics.map((entry) => {
    const path = pathData.paths.find((p: { id: string }) => p.id === entry.id)!;
    const first = data.rows.find((r) => r.id === entry.id)!;
    const matchup = entry.key === 'chemins';
    const duel = matchup
      ? data.rows.find((r) => r.id === path.duels[0])
      : undefined;
    const title = matchup
      ? t('Du premier au second tour', 'From first round to run-off')
      : t('La deuxième place', 'The race for second place');
    const end = new Intl.DateTimeFormat(t('fr-FR', 'en-GB'), {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(new Date(first.end));
    const dateLabel =
      first.institute +
      ' · ' +
      t('fin de terrain le ', 'fieldwork ended ') +
      end;
    const context = first.title
      .replace(/^[^·]+ · /, '')
      .replace(/^./u, (c) => c.toLocaleUpperCase());
    const lines: string[] = [];
    for (const word of context.split(' ')) {
      const last = lines.at(-1);
      if (!last || last.length + word.length > 39) lines.push(word);
      else lines[lines.length - 1] += ' ' + word;
    }
    const offset = lines.length * 19;
    const ids: string[] = matchup
      ? path.leaders
      : [...path.second, ...path.third];
    const sources = [
      { url: first.source, label: t('Premier tour', 'First round') },
    ];
    if (duel)
      sources.push({ url: duel.source, label: t('Second tour', 'Run-off') });
    const labels = ids.map((id) => {
      const one = scoreOf(first, id),
        two = duel && scoreOf(duel, id);
      return { name: names.get(id)!, one: one.value, two: two?.value };
    });
    const note = duel
      ? t(
          'Deux questions distinctes de la même enquête.',
          'Two separate questions in the same survey.',
        )
      : t('Écart publié de ', 'Published gap of ') +
        fmt(path.gap) +
        t(' point.', ' percentage point.');
    const alt = [
      title,
      dateLabel,
      context,
      ...labels.map(
        (l) => l.name + ' ' + pct(l.one) + (duel ? ' / ' + pct(l.two) : ''),
      ),
      note,
    ].join(' · ');
    const page = entry.check.replace('/radar/parcours/', base);
    const livePath = base + entry.key + '.svg';
    const heading = t('Premier tour', 'First round');
    const ink = '#173746',
      green = '#12685d',
      rust = '#94481e';
    const label = (
      x: number,
      y: number,
      txt: string,
      size = 16,
      end = false,
      color = ink,
      weight = 450,
    ) =>
      '<text x="' +
      x +
      '" y="' +
      y +
      '" font-size="' +
      size +
      '" fill="' +
      color +
      '" font-weight="' +
      weight +
      '" text-anchor="' +
      (end ? 'end' : 'start') +
      '">' +
      escapeHtml(txt) +
      '</text>';
    const bar = (
      x: number,
      y: number,
      v: number,
      length: number,
      color: string,
    ) =>
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      length +
      '" height="8" rx="3" fill="#e1e9e7"/><rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      (v * length) / 100 +
      '" height="8" rx="3" fill="' +
      color +
      '"/>';
    const short =
      first.institute === 'Toluna Harris Interactive'
        ? 'Harris Interactive'
        : first.institute;
    const pageNumber = new URL(first.source).hash.match(/^#page=(\d+)$/)?.[1];
    const graphic = creditStudioGraphic(
      {
        title,
        alt,
        width: 400,
        height: 310 + offset,
        dateLabel,
        page,
        sources,
        svg:
          '<rect width="400" height="' +
          (310 + offset) +
          '" rx="8" fill="#f7faf9"/><g font-family="system-ui,sans-serif">' +
          label(18, 33, title, 22, false, ink, 560) +
          label(
            18,
            60,
            short + ' · ' + end + (pageNumber ? ' · p. ' + pageNumber : ''),
            15,
            false,
            green,
          ) +
          lines.map((line, i) => label(18, 82 + 19 * i, line, 14)).join('') +
          '<g transform="translate(0 ' +
          offset +
          ')">' +
          (duel
            ? label(18, 98, t('Premier tour', 'First round'), 15) +
              label(220, 98, t('Second tour', 'Run-off'), 15)
            : label(18, 98, heading, 15)) +
          labels
            .map((l, i) => {
              const y = 129 + 75 * i;
              const color = i ? rust : green;
              const who =
                (!duel
                  ? i
                    ? t('3ᵉ · ', '3rd · ')
                    : t('2ᵉ · ', '2nd · ')
                  : '') + l.name;
              return (
                label(18, y, who, who.length > 29 ? 15 : 17, false, ink, 550) +
                (duel
                  ? label(171, y + 22, pct(l.one), 16, true, color) +
                    bar(18, y + 13, l.one, 91, color) +
                    label(200, y + 22, '→', 18, true) +
                    label(382, y + 22, pct(l.two), 16, true, color) +
                    bar(220, y + 13, l.two, 96, color)
                  : label(382, y + 22, pct(l.one), 16, true, color) +
                    bar(18, y + 13, l.one, 282, color))
              );
            })
            .join('') +
          label(18, 283, note, 14) +
          '</g></g>',
      },
      'radar',
      language,
    );
    const code = (frozen: boolean) =>
      publicationCode(
        graphic,
        livePath,
        page,
        title +
          ' · ' +
          t(
            'dernière enquête retenue par Polradar',
            'latest eligible Polradar poll',
          ),
        frozen,
        {
          href: '/api/radar/parcours.json',
          label: t('Données actuelles (JSON)', 'Current data (JSON)'),
        },
        language,
      );
    return {
      ...entry,
      graphic,
      context,
      livePath,
      page,
      live: code(false),
      frozen: code(true),
    };
  });
}
export function chartRoutes(language: 'fr' | 'en') {
  return pathGraphics(language).map(({ key, graphic }) => ({
    params: { key },
    props: { svg: graphic.svg },
  }));
}
