type Column = {
  matches: number;
  counter: HTMLElement;
  tab: HTMLButtonElement;
  toggle: (filtered: boolean) => void;
};

export function setupChartFilter(
  columns: Column[],
  selected: () => number,
  activate: (index: number) => void,
) {
  const label = document.querySelector<HTMLElement>(
    '#comparison-chart-filter',
  )!;
  const input = label.querySelector('input')!;
  const total = columns.reduce((sum, column) => sum + column.matches, 0);
  input.checked = false;
  label.hidden = !total;
  label.querySelector('span')!.textContent = String(total);

  const en = document.documentElement.lang === 'en';
  const updates = columns.map(({ matches, counter, tab, toggle }) => {
    const original = counter.textContent;
    const name = tab.textContent;
    const filteredText = en
      ? matches
        ? matches +
          (matches === 1 ? ' policy with a chart' : ' policies with charts')
        : 'No policies with charts'
      : matches
        ? matches +
          (matches === 1 ? ' mesure avec graphique' : ' mesures avec graphique')
        : 'Aucune mesure avec graphique';
    return (filtered: boolean) => {
      counter.textContent = filtered ? filteredText : original;
      counter.hidden = !counter.textContent;
      tab.textContent = filtered ? name + ' · ' + matches : name;
      toggle(filtered);
    };
  });
  let previous = 0;
  input.onchange = () => {
    const filtered = input.checked;
    if (filtered) previous = selected();
    for (const update of updates) update(filtered);
    const first = columns.findIndex(({ matches }) => matches > 0);
    activate(filtered && !columns[previous].matches ? first : previous);
  };
}
