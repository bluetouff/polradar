import { maxComparisonCandidates } from '../lib/compare-selection';

export function initGallery(
  form: HTMLFormElement,
  theme: HTMLSelectElement,
  question: HTMLSelectElement,
  selects: HTMLSelectElement[],
  choose: (ids: string[]) => void,
) {
  const strip = form.querySelector<HTMLElement>('#portrait-strip')!;
  const portraits = Array.from(
    strip.querySelectorAll<HTMLButtonElement>('[data-face]'),
  );
  const photos = new Map(
    portraits.map((button) => [
      button.dataset.face!,
      button.querySelector<HTMLElement>('.face-photo')!,
    ]),
  );
  const quick = form.querySelector<HTMLSelectElement>('.quick-subject')!;
  const shortcuts =
    form.querySelectorAll<HTMLButtonElement>('[data-quick-theme]');
  const back = form.querySelector<HTMLButtonElement>('[data-scroll="-1"]')!;
  const next = form.querySelector<HTMLButtonElement>('[data-scroll="1"]')!;
  const range = form.querySelector<HTMLElement>('[data-range]')!;
  const count = form.querySelector<HTMLElement>('[data-selection-count]')!;
  let selected: string[] = [];
  function stride() {
    return (
      portraits[1]?.offsetLeft - portraits[0]?.offsetLeft ||
      strip.clientWidth ||
      1
    );
  }
  function pageSize() {
    return Math.max(1, Math.round(strip.clientWidth / stride()));
  }
  function position() {
    const size = pageSize();
    const first = Math.max(0, Math.round(strip.scrollLeft / stride()));
    const last = Math.min(portraits.length, first + size);
    range.textContent = first + 1 + ' – ' + last + ' / ' + portraits.length;
    back.setAttribute('aria-disabled', String(first === 0));
    next.setAttribute('aria-disabled', String(last === portraits.length));
  }
  for (const arrow of [back, next]) {
    arrow.addEventListener('click', () => {
      if (arrow.getAttribute('aria-disabled') === 'true') return;
      strip.scrollBy({
        left: Number(arrow.dataset.scroll) * pageSize() * stride(),
      });
    });
  }
  strip.addEventListener('scroll', position, { passive: true });
  new ResizeObserver(position).observe(strip);
  position();
  for (const button of portraits) {
    button.addEventListener('click', () => {
      const id = button.dataset.face!;
      if (selected.includes(id)) choose(selected.filter((key) => key !== id));
      else if (selected.length < maxComparisonCandidates)
        choose([...selected, id]);
    });
  }
  function pickTheme(id: string) {
    theme.value = id;
    question.value = '';
    theme.dispatchEvent(new Event('change', { bubbles: true }));
  }
  quick.addEventListener('change', (event) => {
    event.stopPropagation();
    pickTheme(quick.value);
  });
  for (const shortcut of shortcuts)
    shortcut.addEventListener('click', () =>
      pickTheme(shortcut.dataset.quickTheme!),
    );
  function refresh(active: string[], topic: string) {
    selected = active;
    quick.value = topic;
    for (const shortcut of shortcuts)
      shortcut.setAttribute(
        'aria-pressed',
        String(shortcut.dataset.quickTheme === topic),
      );
    for (const button of portraits) {
      const on = active.includes(button.dataset.face!);
      button.setAttribute('aria-pressed', String(on));
      button.setAttribute(
        'aria-disabled',
        String(!on && active.length >= maxComparisonCandidates),
      );
    }
    count.textContent =
      active.length === maxComparisonCandidates
        ? '6 sur 6 · sélection complète'
        : active.length +
          ' sur ' +
          maxComparisonCandidates +
          ' · ' +
          (active.length < 2 ? '2 minimum' : 'sélection');
    selects.forEach((select, index) => {
      const face =
        select.parentElement!.querySelector<HTMLElement>('.chosen-face')!;
      const photo = photos.get(select.value);
      face.replaceChildren(photo ? photo.cloneNode(true) : String(index + 1));
    });
  }
  return { refresh, photos };
}
