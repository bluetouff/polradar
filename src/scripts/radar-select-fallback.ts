const filters =
  '.rf select, .radar-compare-menu select, .rsw-extra select, .radar-table-controls select, #duels-selection, #series-selection, [data-chron-controls] select';

export function enhanceRadarSelectFallback(
  home: HTMLElement,
  dialog: HTMLDialogElement,
) {
  if (
    typeof dialog.showModal !== 'function' ||
    (CSS.supports('appearance: base-select') &&
      CSS.supports('selector(::picker(select))'))
  )
    return;

  const mobile = matchMedia('(max-width: 38rem)');
  const title = dialog.querySelector<HTMLElement>('h2')!;
  const choices = dialog.querySelector<HTMLElement>(
    '[data-radar-select-options]',
  )!;
  const fields = new WeakMap<
    HTMLSelectElement,
    { trigger: HTMLButtonElement; name: string }
  >();
  let frame = 0;

  function show(select: HTMLSelectElement, name: string) {
    title.textContent = name;
    choices.replaceChildren();
    let active: HTMLButtonElement | undefined;
    let group: HTMLOptGroupElement | undefined;
    let list = choices;
    for (const option of select.options) {
      if (option.hidden) continue;
      const parent = option.parentElement;
      if (parent instanceof HTMLOptGroupElement && parent.hidden) continue;
      const nextGroup =
        parent instanceof HTMLOptGroupElement ? parent : undefined;
      if (group !== nextGroup) {
        group = nextGroup;
        list = choices;
        if (group) {
          list = document.createElement('div');
          list.setAttribute('role', 'group');
          list.setAttribute('aria-label', group.label);
          const heading = document.createElement('h3');
          heading.textContent = group.label;
          list.append(heading);
          choices.append(list);
        }
      }
      const choice = document.createElement('button');
      choice.type = 'button';
      choice.textContent = option.label;
      choice.disabled = option.disabled || Boolean(group?.disabled);
      if (option.selected) {
        choice.setAttribute('aria-current', 'true');
        active = choice;
      }
      choice.addEventListener('click', () => {
        dialog.close();
        if (
          !select.isConnected ||
          select.disabled ||
          !select.contains(option) ||
          option.selected
        )
          return;
        select.selectedIndex = option.index;
        select.dispatchEvent(new Event('input', { bubbles: true }));
        select.dispatchEvent(new Event('change', { bubbles: true }));
      });
      list.append(choice);
    }
    dialog.showModal();
    active?.scrollIntoView({ block: 'nearest' });
  }

  function bind(select: HTMLSelectElement) {
    const label = select.labels?.[0];
    if (!label) return;
    const copy = label.cloneNode(true) as HTMLLabelElement;
    copy.querySelector('select')?.remove();
    const name = copy.textContent!.trim();
    const focused = document.activeElement === select;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'radar-select-trigger';
    trigger.dataset.radarLegacySelect = '';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', dialog.id);
    trigger.addEventListener('click', () => show(select, name));
    if (label.contains(select)) {
      const field = document.createElement('div');
      field.className = 'radar-select-field';
      label.before(field);
      field.append(label, trigger);
    } else {
      select.after(trigger);
    }
    label.addEventListener('click', (event) => {
      if (!mobile.matches || trigger.disabled) return;
      event.preventDefault();
      trigger.focus();
      show(select, name);
    });
    const field = { trigger, name };
    fields.set(select, field);
    select.classList.add('radar-select-source');
    if (focused) trigger.focus({ preventScroll: true });
    return field;
  }

  function refresh() {
    frame = 0;
    if (!mobile.matches) return;
    for (const select of home.querySelectorAll<HTMLSelectElement>(filters)) {
      const field = fields.get(select) ?? bind(select);
      if (!field) continue;
      const { trigger, name } = field;
      const selected = select.selectedOptions[0]?.label ?? '';
      trigger.disabled = select.disabled || !select.options.length;
      if (
        trigger.getAttribute('aria-label') &&
        trigger.textContent === selected
      )
        continue;
      trigger.textContent = selected;
      trigger.setAttribute(
        'aria-label',
        selected ? `${name} · ${selected}` : name,
      );
    }
  }

  function schedule() {
    if (mobile.matches && !frame) frame = requestAnimationFrame(refresh);
  }

  new MutationObserver((records) => {
    if (
      records.some(
        ({ target, addedNodes }) =>
          (target instanceof Element && target.closest('select')) ||
          Array.from(addedNodes).some(
            (node) =>
              node instanceof Element &&
              (node.matches(filters) || node.querySelector(filters)),
          ),
      )
    )
      schedule();
  }).observe(home, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'selected', 'label'],
  });
  home.addEventListener('input', schedule);
  home.addEventListener('change', schedule);
  window.addEventListener('hashchange', schedule);
  window.addEventListener('popstate', schedule);
  mobile.addEventListener('change', () => {
    if (!mobile.matches && dialog.open) dialog.close();
    schedule();
  });
  schedule();
}
