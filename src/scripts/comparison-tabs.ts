const tabSelector = 'button[role="tab"]';

export function revealComparisonTab(list: HTMLElement, tab: HTMLButtonElement) {
  if (list.hidden || list.scrollWidth <= list.clientWidth) return;
  const left = list.getBoundingClientRect().left + list.clientLeft;
  const right = left + list.clientWidth;
  const bounds = tab.getBoundingClientRect();
  if (bounds.left < left) {
    list.scrollBy({ left: bounds.left - left, behavior: 'instant' });
  } else if (bounds.right > right) {
    list.scrollBy({ left: bounds.right - right, behavior: 'instant' });
  }
}

export function bindComparisonTabs(
  list: HTMLElement,
  activate: (tab: HTMLButtonElement) => void,
) {
  const isAvailable = (tab: HTMLButtonElement) =>
    !tab.hidden && !tab.disabled && tab.closest('[role="tablist"]') === list;

  const tabFrom = (target: EventTarget | null) => {
    const tab =
      target instanceof Element
        ? target.closest<HTMLButtonElement>(tabSelector)
        : null;
    return tab && isAvailable(tab) ? tab : null;
  };

  const select = (tab: HTMLButtonElement) => {
    activate(tab);
    tab.focus({ preventScroll: true });
    revealComparisonTab(list, tab);
  };

  list.addEventListener('click', (event) => {
    if (event.defaultPrevented || list.hidden) return;
    const tab = tabFrom(event.target);
    if (tab) select(tab);
  });

  list.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      list.hidden ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey
    )
      return;
    const tab = tabFrom(event.target);
    if (!tab) return;

    const tabs = Array.from(
      list.querySelectorAll<HTMLButtonElement>(tabSelector),
    ).filter(isAvailable);
    const index = tabs.indexOf(tab);
    const destinations: Record<string, number> = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    if (!Object.hasOwn(destinations, event.key)) return;
    event.preventDefault();
    select(tabs[destinations[event.key]]);
  });
}
