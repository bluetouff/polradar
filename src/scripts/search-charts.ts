const template = document.querySelector<HTMLTemplateElement>(
  '#search-chart-template',
);
export const chartPositions = new Set(
  template?.dataset.positions?.split(' ').filter(Boolean).map(Number),
);

export function updateChartFilter(label: HTMLLabelElement, total: number) {
  label.querySelector('span')!.textContent = String(total);
  label.hidden = !total && !label.querySelector('input')!.checked;
}

export function chartFilter(controls: string, total: number, pageOnly = false) {
  if (!template || !total) return;
  const label = template.content
    .querySelector('label')!
    .cloneNode(true) as HTMLLabelElement;
  label.id = pageOnly ? 'answer-chart-filter' : 'search-chart-filter';
  if (!pageOnly) label.querySelector('small')!.remove();
  const input = label.querySelector('input')!;
  input.setAttribute('aria-controls', controls);
  updateChartFilter(label, total);
  return { label, input };
}

// Documentary answers are cursor-paginated. Only the visible batch has
// verified versions and deduplicated cards. Never request another page here.
export function answerChartFilter(items: HTMLElement[], controls: string) {
  const charts = items.map((item) => !!item.querySelector('[data-economy]'));
  const filter = chartFilter(controls, charts.filter(Boolean).length, true);
  if (!filter) return;
  const visible = (index: number) => !filter.input.checked || charts[index];
  filter.input.addEventListener('change', () => {
    items.forEach((item, index) => {
      item.hidden = !visible(index);
    });
  });
  return { label: filter.label, visible };
}
