import { english, t } from './browser-copy';
import { matchView, type Match } from '../lib/poll-match-view';
import type { MatchData } from '../lib/poll-match';

function start(root: HTMLElement) {
  const { groups, start, limit } = JSON.parse(
    root.dataset.comparisons!,
  ) as MatchData;
  const survey = root.querySelector<HTMLSelectElement>('#pc-survey')!;
  const lists = [...root.querySelectorAll<HTMLElement>('.pc-list')];
  const [a, b] = lists.map((l) => l.querySelector('select')!);
  const swap = root.querySelector<HTMLButtonElement>('.pc-swap')!;
  const body = root.querySelector('tbody')!;
  const prototype = body.rows[0];
  const roster = root.querySelectorAll<HTMLElement>('#pc-roster section');
  let group = groups.find((g) => g.id === survey.value)!;
  let active = group.matches.find((p) => p.id === start)!;
  let reversed = false;

  function select(match: Match, reverse: boolean, update = true) {
    active = match;
    reversed = reverse;
    const {
      common,
      lists: choices,
      changes,
    } = matchView(group, active, reversed, limit, english);
    survey.value = group.id;
    root.querySelector('[data-changes]')!.textContent = changes;
    root.querySelector('[data-survey-title]')!.textContent = group.title;
    const first = reverse ? match.b : match.a;
    const otherChoices = new Set(
      group.matches.flatMap((m) =>
        m.a === first ? [m.b] : m.b === first ? [m.a] : [],
      ),
    );
    choices.forEach((choice, i) => {
      const box = lists[i];
      const input = box.querySelector('select')!;
      input.replaceChildren(
        ...group.options.flatMap((o, n) =>
          i === 1 && !otherChoices.has(n)
            ? []
            : [
                new Option(
                  o.title + ' · ' + o.count + t(' noms', ' candidates'),
                  o.id,
                  false,
                  o.id === choice.id,
                ),
              ],
        ),
      );
      box.querySelector('[data-title]')!.textContent = choice.title;
      box.querySelector('[data-count]')!.textContent = choice.countLabel;
      box.querySelector('[data-fieldwork]')!.textContent = group.title;
      box.querySelector('[data-base]')!.textContent = choice.base;
      const link = box.querySelector('a')!;
      link.href = choice.source;
      link.textContent = choice.sourceLabel;
      const side = roster[i];
      side.hidden = !choice.only.length;
      side.querySelector('h4 span')!.textContent =
        '(' + choice.only.length + ')';
      side.querySelector('ul')!.replaceChildren(
        ...choice.only.map((row) => {
          const item = document.createElement('li');
          const name = document.createElement('span');
          const score = document.createElement('strong');
          name.textContent = row.name;
          score.textContent = row.score;
          item.append(name, score);
          return item;
        }),
      );
    });
    body.replaceChildren(
      ...common.map((row) => {
        const tr = prototype.cloneNode(true) as HTMLTableRowElement;
        tr.dataset.muted = String(row.muted);
        tr.querySelector('[data-name]')!.textContent = row.name;
        const face = tr.querySelector('.pc-face')!;
        const photo = document.getElementById('pc-person-' + row.id);
        face.replaceChildren(
          photo instanceof HTMLTemplateElement
            ? photo.content.cloneNode(true)
            : row.name
                .split(/[\s-]+/)
                .map((x) => x[0])
                .slice(0, 3)
                .join(''),
        );
        tr.querySelector('[data-a] b')!.textContent = row.a;
        tr.querySelector('[data-b] b')!.textContent = row.b;
        tr.querySelector('.pc-gap strong')!.textContent = row.gap;
        const chart = tr.querySelector('.pc-meter svg')!;
        chart.toggleAttribute('data-missing', row.delta === null);
        const rect = chart.querySelector('rect')!;
        rect.setAttribute('x', String(row.x));
        rect.setAttribute('width', String(row.width));
        return tr;
      }),
    );
    root.querySelector('[data-cue]')!.textContent = active.cue;
    root.querySelector<HTMLAnchorElement>('[data-radar-proof]')!.href =
      active.radar;
    if (update) {
      history.replaceState(
        null,
        '',
        '#comparaison=' + active.id + (reversed ? '&inverse=1' : ''),
      );
      root.querySelector('[role=status]')!.textContent =
        group.title +
        '. ' +
        choices.map((c) => c.letter + ' · ' + c.title).join('. ') +
        '. ' +
        common.length +
        t(' candidats en commun.', ' candidates in common.');
    }
  }

  function restore() {
    const hash = new URLSearchParams(location.hash.slice(1));
    const requested = hash.get('comparaison');
    const target = groups.find((g) =>
      g.matches.some((p) => p.id === requested),
    );
    if (!target) return false;
    group = target;
    select(
      group.matches.find((p) => p.id === requested)!,
      hash.get('inverse') === '1',
      false,
    );
    return true;
  }
  if (!restore()) select(active, false, false);
  window.addEventListener('hashchange', restore);
  root
    .querySelector('a[href="#pc-roster"]')!
    .addEventListener('click', (event) => {
      if (
        event instanceof MouseEvent &&
        (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      )
        return;
      event.preventDefault();
      const roster = root.querySelector<HTMLElement>('#pc-roster')!;
      roster.focus({ preventScroll: true });
      roster.scrollIntoView();
    });
  survey.addEventListener('change', () => {
    group = groups.find((g) => g.id === survey.value)!;
    select(
      group.matches.find((p) => p.id === start) ?? group.matches[0],
      false,
    );
  });
  function choose() {
    const left = group.options.findIndex((o) => o.id === a.value);
    const right = group.options.findIndex((o) => o.id === b.value);
    if (left === right) return select(active, !reversed);
    const valid = group.matches.filter((p) => p.a === left || p.b === left);
    const next = valid.find((p) => p.a === right || p.b === right) ?? valid[0];
    select(next, next.b === left);
  }
  a.addEventListener('change', choose);
  b.addEventListener('change', choose);
  swap.addEventListener('click', () => select(active, !reversed));
  for (const control of [survey, a, b, swap]) control.hidden = false;
}
const comparison = document.querySelector<HTMLElement>('[data-comparisons]');
if (comparison) start(comparison);
