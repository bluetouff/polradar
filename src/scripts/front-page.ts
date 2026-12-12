import { english, t } from './browser-copy';
import {
  readSavedViews,
  removeSavedView,
  savedViewsKey,
  saveView,
} from './saved-views';

const root = document.querySelector<HTMLElement>('.home-front')!;
const cover = root.querySelector<HTMLElement>('#front-preview')!;
const art = cover.querySelector<HTMLElement>('.cover-art')!;
const story = cover.querySelector<HTMLElement>('.cover-story')!;
const calendar = cover.querySelector<HTMLElement>('.cover-default')!;
const [dates, read] = cover.querySelectorAll<HTMLAnchorElement>('.cover-read');
const save = cover.querySelector<HTMLButtonElement>('.cover-save')!;
const status = cover.querySelector<HTMLElement>('.cover-status')!;
const language = english ? 'en' : 'fr';
const motion = matchMedia('(prefers-reduced-motion: no-preference)');
const items = Array.from(
  root.querySelectorAll<HTMLElement>('.home-brief'),
  (row, index) => {
    const link = row.querySelector<HTMLAnchorElement>('h3 a')!;
    const id = row.dataset.briefId;
    const title = link.textContent.trim();
    const params = new URLSearchParams(id ? { brief: id } : { calendar: '1' });
    const button = row.querySelector<HTMLButtonElement>('h3 button')!;
    button.textContent = title;
    button.setAttribute('aria-controls', cover.id);
    button.setAttribute('aria-pressed', String(index === 0));
    button.addEventListener('click', () => {
      select(index);
      if (art.getBoundingClientRect().bottom < 60) {
        cover.scrollIntoView({
          block: 'start',
          behavior: motion.matches ? 'smooth' : 'instant',
        });
      }
    });
    link.hidden = true;
    button.hidden = false;
    return { row, button, title, params, href: link.pathname };
  },
);
let active = 0;

function select(index: number) {
  if (active === index) return;
  const forward = index > active;
  active = index;
  const { row, href, title } = items[index];
  for (const item of items) {
    item.row.classList.toggle('is-current', item.row === row);
    item.button.setAttribute('aria-pressed', String(item.row === row));
  }
  art.querySelectorAll('.feature-drawing').forEach((image) => image.remove());
  const original = row.querySelector<HTMLImageElement>('img');
  const incoming = original?.cloneNode() as HTMLImageElement | undefined;
  if (incoming) {
    incoming.className = 'feature-drawing';
    incoming.alt = '';
    art.append(incoming);
  }
  calendar.hidden = dates.hidden = index !== 0;
  story.hidden = read.hidden = index === 0;
  if (index) {
    story.querySelector('h2')!.textContent = title;
    story.querySelector('.cover-kicker')!.textContent =
      row.querySelector('.home-brief-meta')!.textContent;
    story.querySelector('.cover-deck')!.textContent =
      row.querySelector('.home-brief-deck span')?.textContent ?? '';
    read.href = href;
  }
  if (motion.matches) {
    art.animate(
      [
        {
          clipPath: forward
            ? 'polygon(0 0,0 0,-25% 100%,0 100%)'
            : 'polygon(125% 0,100% 0,100% 100%,100% 100%)',
        },
        { clipPath: 'polygon(0 0,125% 0,100% 100%,0 100%)' },
      ],
      { duration: 480, easing: 'cubic-bezier(.22,.75,.22,1)' },
    );
    (index ? story : calendar).animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 280, easing: 'ease-out' },
    );
  }
  renderSave();
}

let start: { x: number; y: number } | undefined;
art.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary || event.button !== 0) return;
  start = { x: event.clientX, y: event.clientY };
  art.setPointerCapture(event.pointerId);
});
art.addEventListener('pointercancel', () => {
  start = undefined;
});
art.addEventListener('pointerup', (event) => {
  if (!start || !event.isPrimary) return;
  const dx = event.clientX - start.x,
    dy = event.clientY - start.y;
  start = undefined;
  if (Math.abs(dx) > Math.max(38, 1.5 * Math.abs(dy)))
    select((active + (dx < 0 ? 1 : -1) + items.length) % items.length);
});

function findSaved(params: URLSearchParams) {
  return readSavedViews().find(
    (view) =>
      view.kind === 'reading' &&
      (view.language ?? 'fr') === language &&
      view.parameters === params.toString(),
  );
}

function renderSave(message = '', error = false) {
  let saved = false;
  try {
    saved = !!findSaved(items[active].params);
  } catch {
    // The control remains available if browser storage is enabled later.
  }
  save.setAttribute('aria-pressed', String(saved));
  save.querySelector('span')!.textContent = saved
    ? t('Gardé', 'Saved')
    : t('Garder', 'Save');
  save.querySelector('.icon')!.classList.toggle('i-check', saved);
  save.querySelector('.icon')!.classList.toggle('i-bookmark', !saved);
  status.classList.toggle('error', error);
  status.textContent = message;
}

function bookmarkEffect() {
  if (!motion.matches) return;
  const target = Array.from(
    document.querySelectorAll<HTMLAnchorElement>(
      'a[href="' + (english ? '/en/watchlist/' : '/suivi/') + '"]',
    ),
  ).find((link) => {
    const box = link.getBoundingClientRect();
    return box.width && box.top >= 0 && box.bottom <= innerHeight;
  });
  if (!target) return;
  const to = target.getBoundingClientRect(),
    from = art.getBoundingClientRect();
  const dx = to.left + to.width / 2 - from.left - from.width / 2;
  const dy = to.top + to.height / 2 - from.top - from.height / 2;
  const image =
    art.querySelector('.feature-drawing') ?? art.querySelector('img')!;
  const slip = image.cloneNode() as HTMLImageElement;
  slip.className = 'feature-drawing';
  slip.alt = '';
  slip.removeAttribute('fetchpriority');
  art.append(slip);
  const flight = slip.animate(
    [
      { transform: 'scale(.42) rotate(-5deg)', opacity: 0 },
      {
        transform: 'translateY(-8px) scale(.38) rotate(-4deg)',
        opacity: 1,
        offset: 0.21,
      },
      {
        transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.045)',
        opacity: 0,
      },
    ],
    { duration: 540, easing: 'cubic-bezier(.22,.75,.22,1)' },
  );
  flight.onfinish = flight.oncancel = () => slip.remove();
}

save.addEventListener('click', async () => {
  const item = items[active];
  save.disabled = true;
  try {
    const saved = findSaved(item.params);
    if (saved) {
      await removeSavedView(saved);
      renderSave(t('Retiré de Mon suivi.', 'Removed from My watchlist.'));
    } else {
      const message = await saveView(
        'reading',
        item.params,
        item.title,
        language,
      );
      const success = !!findSaved(item.params);
      renderSave(message, !success);
      if (success && item === items[active]) bookmarkEffect();
    }
  } catch {
    renderSave(
      t(
        'Stockage local indisponible. Réessayez.',
        'Browser storage unavailable. Try again.',
      ),
      true,
    );
  } finally {
    save.disabled = false;
  }
});
window.addEventListener('storage', (e) => {
  if (e.key === null || e.key === savedViewsKey) renderSave();
});
window.addEventListener('pageshow', () => renderSave());
renderSave();
save.hidden = false;
