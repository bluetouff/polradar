import { download } from './ui';

const form = document.querySelector<HTMLFormElement>('[data-consultations]');
if (form) {
  const en = document.documentElement.lang === 'en';
  const panel = form.querySelector('details')!;
  const fields = Array.from(form.querySelectorAll('select'));
  const status = form.querySelector('output')!;
  const empty = document.querySelector<HTMLElement>('.cq-empty')!;
  const notes = document.querySelector<HTMLButtonElement>('.cq-export')!;
  const groups = Array.from(
    document.querySelectorAll<HTMLElement>('.cq-group'),
    (section) => ({
      section,
      rows: Array.from(section.querySelectorAll<HTMLElement>('article')),
      overview: section.querySelector<HTMLElement>('.cq-overview'),
    }),
  );
  const all = groups.flatMap((g) => g.rows);
  function filter() {
    const selected = new URLSearchParams();
    for (const field of fields)
      if (field.value) selected.set(field.name, field.value);
    const match = (key: string, value: string | undefined) =>
      !selected.has(key) || selected.get(key) === value;
    let visible = 0;
    for (const { section, rows, overview } of groups) {
      const show =
        match('org', section.dataset.org) &&
        match('sujet', section.dataset.topic);
      const before = visible;
      for (const row of rows) {
        row.hidden = !(
          show &&
          match('candidat', row.dataset.person) &&
          match('effet', row.dataset.change)
        );
        if (!row.hidden) visible++;
      }
      if (overview) {
        overview.hidden = visible - before < 2;
        for (const link of overview.querySelectorAll('a'))
          link.hidden =
            rows.find((row) => link.hash === '#' + row.id)?.hidden ?? true;
      }
      section.hidden = before === visible;
    }
    status.value = en
      ? visible + ' of ' + all.length + ' positions'
      : visible + ' sur ' + all.length + ' positions';
    notes.disabled = visible === 0;
    empty.hidden = visible !== 0;
    return selected.toString();
  }
  function restore() {
    const fragment = location.hash.slice(1);
    const target = all.find((r) => r.id === fragment);
    if (!fragment || fragment.includes('=') || target?.hidden) {
      const params = new URLSearchParams(fragment);
      for (const field of fields) {
        const value = params.get(field.name);
        field.value =
          Array.from(field.options).find((o) => o.value === value)?.value ?? '';
      }
    }
    if (filter()) panel.open = true;
    if (target) {
      target.querySelector('details')!.open = true;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    }
  }
  function update() {
    const fragment = filter();
    history.replaceState(
      null,
      '',
      location.pathname + location.search + (fragment ? '#' + fragment : ''),
    );
  }
  // Use only the displayed edition, including the passages and the wording of the question.
  notes.addEventListener('click', () => {
    const page = document.querySelector<HTMLElement>('.consultations')!;
    const read = (root: HTMLElement, selector: string) =>
      root.querySelector(selector)!.textContent.trim().replace(/\s+/gu, ' ');
    const lines = [
      'Polradar · ' + read(page, 'h1'),
      '',
      read(page, '.cq-scale span:last-child'),
      read(page, '.cq-method p'),
    ];
    for (const { section, rows } of groups) {
      if (section.hidden) continue;
      lines.push(
        '',
        read(section, 'h2'),
        read(section, '.cq-baseline h3') +
          ' · ' +
          read(section, '.cq-baseline p'),
      );
      for (const ref of section.querySelectorAll<HTMLAnchorElement>(
        '.cq-baseline a',
      ))
        lines.push(ref.href);
      for (const row of rows) {
        if (row.hidden) continue;
        const link = row.querySelector<HTMLAnchorElement>('.cq-links a')!;
        lines.push(
          '',
          read(row, 'h3') + ' · ' + link.textContent.trim(),
          read(row, '.cq-statement'),
          link.href,
          'Polradar · ' +
            read(row, '.cq-effect') +
            ' · ' +
            read(row, '.cq-impact'),
          read(row, 'summary') + ' · ' + read(row, '.cq-follow p'),
          page.dataset.url + '#' + row.id,
          'SHA-256 · ' + row.dataset.digest,
        );
      }
    }
    download(
      lines.join('\n') + '\n',
      'text/plain;charset=utf-8',
      'polradar-consultations-' + (en ? 'en' : 'fr') + '.txt',
    );
  });
  form.addEventListener('change', update);
  // Native reset restores the controls after dispatching the reset event.
  form.addEventListener('reset', () => window.setTimeout(update, 0));
  form.addEventListener('submit', (e) => e.preventDefault());
  window.addEventListener('hashchange', restore);
  form.hidden = false;
  notes.hidden = false;
  panel.open =
    form.clientWidth >
    55 * parseFloat(getComputedStyle(document.documentElement).fontSize);
  restore();
}
