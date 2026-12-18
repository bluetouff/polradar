const number = new Intl.NumberFormat('fr-FR');
const compactNumber = new Intl.NumberFormat('fr-FR', { notation: 'compact' });
const dayFormat = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'short',
  timeZone: 'Europe/Paris',
});
const parisDate = new Intl.DateTimeFormat('fr-FR', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Europe/Paris',
});
const monthFormat = new Intl.DateTimeFormat('fr-FR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Paris',
});
const atNoon = (value) => new Date(`${value}T12:00:00Z`);
const dateLabel = (value) => dayFormat.format(atNoon(value));
const dayMs = 86400000;
const historyLength = 365;
const counts = ['hits', 'profiles', 'bytes'];
const scopes = ['all', 'withoutKnownBots'];
const make = (tag, text, className) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (className) el.className = className;
  return el;
};
let snapshot = null;
let referralLimit = 20;
let displayedDay;
const feedback = document.querySelector('#feedback');
const report = document.querySelector('#report');
const goaccessPanel = document.querySelector('#goaccess-panel');
const validCount = (v) => Number.isSafeInteger(v) && v >= 0;
const validDate = (v) =>
  typeof v === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(atNoon(v).getTime()) &&
  atNoon(v).toISOString().slice(0, 10) === v;
function sumDays(days, scope) {
  const total = { profiles: 0, hits: 0, bytes: 0 };
  for (const day of days) {
    for (const key of counts) total[key] += day[scope][key];
  }
  return total;
}
function validateHistory(history) {
  if (
    !validDate(history?.startDate) ||
    !validDate(history.endDate) ||
    atNoon(history.endDate) - atNoon(history.startDate) !==
      (historyLength - 1) * dayMs ||
    !Array.isArray(history.days) ||
    history.days.length > historyLength ||
    !Array.isArray(history.archived)
  )
    throw Error('Fenêtre annuelle invalide.');
  for (const [rows, archived] of [
    [history.days, false],
    [history.archived, true],
  ]) {
    const dates = new Set();
    for (const row of rows) {
      if (
        !validDate(row?.date) ||
        dates.has(row.date) ||
        row.date > history.endDate ||
        row.date < history.startDate !== archived ||
        !scopes.every(
          (scope) =>
            counts.every((key) => validCount(row[scope]?.[key])) &&
            row[scope].profiles <= row[scope].hits,
        ) ||
        !counts.every((key) => row.withoutKnownBots[key] <= row.all[key])
      )
        throw Error('Observation annuelle ou archivée invalide.');
      dates.add(row.date);
    }
  }
  for (const scope of scopes) {
    if (!Object.values(sumDays(history.days, scope)).every(validCount))
      throw Error('Cumul annuel invalide.');
  }
}
function validate(data) {
  if (
    data?.schemaVersion !== 1 ||
    !['waiting', 'ready'].includes(data.status) ||
    !Number.isFinite(Date.parse(data.generatedAt))
  )
    throw Error('Format du rapport invalide.');
  if (data.history !== undefined) validateHistory(data.history);
  if (data.status === 'waiting') return data;
  if (
    !validDate(data.firstDate) ||
    !validDate(data.lastDate) ||
    data.firstDate > data.lastDate
  )
    throw Error('Période GoAccess invalide.');
  for (const view of [data.all, data.withoutKnownBots]) {
    if (
      !view ||
      !['requests', 'dailyProfiles', 'bytes'].every((k) => validCount(view[k]))
    )
      throw Error('Indicateurs GoAccess invalides.');
    for (const panel of [
      'visitors',
      'requests',
      'not_found',
      'visit_time',
      'referring_sites',
      'browsers',
      'status_codes',
      ...(goaccessPanel ? ['static_requests'] : []),
    ]) {
      const rows = view.panels?.[panel];
      if (
        !Array.isArray(rows) ||
        rows.length > 10000 ||
        rows.some(
          (r) =>
            typeof r.label !== 'string' ||
            r.label.length > 500 ||
            !['hits', 'profiles', 'bytes'].every((k) => validCount(r[k])) ||
            r.profiles > r.hits,
        )
      )
        throw Error('Détail GoAccess invalide.');
    }
    const daily = view.panels.visitors;
    if (
      new Set(daily.map((r) => r.label)).size !== daily.length ||
      daily.some(
        (r) =>
          !validDate(r.label) ||
          r.label < data.firstDate ||
          r.label > data.lastDate,
      )
    )
      throw Error('Dates quotidiennes incohérentes.');
    if (
      daily.reduce((sum, r) => sum + r.hits, 0) !== view.requests ||
      daily.reduce((sum, r) => sum + r.profiles, 0) !== view.dailyProfiles ||
      daily.reduce((sum, r) => sum + r.bytes, 0) !== view.bytes
    )
      throw Error('Total quotidien incohérent.');
  }
  if (
    data.withoutKnownBots.requests > data.all.requests ||
    data.withoutKnownBots.dailyProfiles > data.all.dailyProfiles
  )
    throw Error('Filtre robots incohérent.');
  return data;
}
function byteLabel(bytes) {
  if (bytes < 1000) return `${number.format(bytes)} octets`;
  const scale = bytes >= 1e9 ? 1e9 : bytes >= 1e6 ? 1e6 : 1e3;
  return `${number.format(Math.round((bytes / scale) * 100) / 100)} ${scale === 1e9 ? 'Go' : scale === 1e6 ? 'Mo' : 'ko'}`;
}
const isDomain = (label) =>
  label.length <= 253 &&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(label);
const isInternal = (label) =>
  ['polradar.fr', 'www.polradar.fr'].includes(label.toLowerCase());
function meter(value, max, label) {
  const el = make('meter');
  el.min = 0;
  el.max = Math.max(1, max);
  el.value = value;
  el.setAttribute('aria-label', label);
  return el;
}
function referralTable(rows) {
  const table = make('table', undefined, 'referral-table');
  const head = make('thead'),
    line = make('tr');
  for (const label of ['Site', 'Requêtes', 'Uniques cumulés']) {
    const th = make('th', label);
    th.scope = 'col';
    line.append(th);
  }
  head.append(line);
  table.append(head);
  const body = make('tbody'),
    max = Math.max(1, ...rows.map((r) => r.hits));
  for (const row of rows) {
    const line = make('tr'),
      site = make('th');
    site.scope = 'row';
    site.append(
      make('span', row.label),
      meter(
        row.hits,
        max,
        `${row.label} : ${number.format(row.hits)} requêtes`,
      ),
    );
    line.append(
      site,
      make('td', number.format(row.hits)),
      make('td', number.format(row.profiles)),
    );
    body.append(line);
  }
  table.append(body);
  return table;
}
function renderReferrals(view, period) {
  const external = view.panels.referring_sites
    .filter((r) => isDomain(r.label) && !isInternal(r.label))
    .sort((a, b) => b.hits - a.hits || a.label.localeCompare(b.label));
  const other = view.panels.referring_sites
    .filter((r) => !isDomain(r.label) || isInternal(r.label))
    .sort((a, b) => b.hits - a.hits);
  const distinct = new Set(external.map((r) => r.label.toLowerCase())).size;
  const summary = document.querySelector('#referral-summary');
  summary.textContent = `${period} · ${number.format(distinct)} ${distinct === 1 ? 'domaine externe recensé' : 'domaines externes recensés'}`;
  const target = document.querySelector('#referral-table');
  target.replaceChildren();
  if (external.length)
    target.append(referralTable(external.slice(0, referralLimit)));
  else target.append(make('p', 'Aucun site externe recensé dans ce filtre.'));
  const more = document.querySelector('#referral-more');
  more.hidden = external.length <= referralLimit;
  more.textContent = `Voir les ${number.format(Math.min(20, Math.max(0, external.length - referralLimit)))} lignes suivantes`;
  const internal = document.querySelector('#referral-other');
  internal.replaceChildren();
  if (other.length) {
    const details = make('details');
    details.append(
      make('summary', 'Navigation interne et référents non retenus'),
      referralTable(other),
    );
    internal.append(details);
  }
  return distinct;
}
const periodLabel = (first, last) =>
  first === last
    ? `Le ${dateLabel(first)}`
    : `Du ${dateLabel(first)} au ${dateLabel(last)}`;
const currentScope = () => document.querySelector('#scope').value;
const currentMetric = () => document.querySelector('#daily-metric').value;
const dateOrder = (a, b) => b.date.localeCompare(a.date);
function parisToday() {
  const { year, month, day } = Object.fromEntries(
    parisDate.formatToParts(new Date()).map(({ type, value }) => [type, value]),
  );
  return `${year}-${month}-${day}`;
}
function renderMetrics(metrics, totals, profileNote, sites) {
  const { profiles, hits, bytes } = totals ?? {};
  metrics.replaceChildren();
  const cards = [
    ['Visiteurs uniques', profiles, profileNote, number.format],
    [
      'Requêtes analysées',
      hits,
      'Ressources et erreurs incluses',
      number.format,
    ],
    [
      'Données transférées',
      bytes,
      'Octets consignés dans les journaux',
      byteLabel,
    ],
  ];
  if (sites !== undefined)
    cards.splice(2, 0, [
      'Sites référents',
      sites,
      'Domaines externes recensés',
      number.format,
    ]);
  for (const [label, value, note, format] of cards) {
    const card = make('article');
    const unavailable = value == null;
    const figure = make('strong', unavailable ? 'Indisponible' : format(value));
    figure.toggleAttribute('data-unavailable', unavailable);
    card.append(make('span', label), figure);
    if (profileNote) card.append(make('small', note));
    metrics.append(card);
  }
}
function observedDay(data, date, scope) {
  if (data.history)
    return data.history.days.find((row) => row.date === date)?.[scope];
  if (!data.all.panels.visitors.some((row) => row.label === date)) return;
  return (
    data[scope].panels.visitors.find((row) => row.label === date) ?? {
      hits: 0,
      profiles: 0,
      bytes: 0,
    }
  );
}
function renderToday(data, date, scope, stale) {
  const day = observedDay(data, date, scope);
  renderMetrics(document.querySelector('#today-metrics'), day);
  document.querySelector('#today-note').textContent = day
    ? stale
      ? 'Dernier relevé disponible · journée partielle'
      : 'Journée en cours · heure de Paris'
    : 'Aucun relevé pour aujourd’hui';
}
function renderLegacyDaily(daily, metric) {
  const chart = document.querySelector('#daily-chart');
  chart.replaceChildren();
  const unit = metric === 'profiles' ? 'visiteurs uniques' : 'requêtes';
  if (!daily.length)
    chart.append(make('p', 'Aucune observation dans ce filtre.'));
  else {
    const max = Math.max(1, ...daily.map((r) => r[metric]));
    const grid = make('div', undefined, 'daily-bars');
    [...daily]
      .sort((a, b) => a.label.localeCompare(b.label))
      .forEach((row) => {
        const bar = make('div', undefined, 'day');
        bar.append(
          make('strong', number.format(row[metric])),
          meter(
            row[metric],
            max,
            `${dateLabel(row.label)} : ${number.format(row[metric])} ${unit}`,
          ),
          make('span', dateLabel(row.label)),
        );
        grid.append(bar);
      });
    chart.append(grid);
  }
}
function renderRawPanels(view) {
  const panels = document.querySelector('#panels');
  panels.replaceChildren();
  for (const [key, title] of [
    ['requests', 'Pages et chemins demandés'],
    ['visit_time', 'Heures observées'],
    ['browsers', 'Navigateurs et robots'],
    ['status_codes', 'Codes HTTP'],
    ['not_found', 'Chemins en erreur 404'],
  ]) {
    const section = make('section', undefined, 'chart-panel');
    section.append(make('h2', title));
    const rows = [...view.panels[key]]
      .sort((a, b) =>
        key === 'visit_time' ? a.label.localeCompare(b.label) : b.hits - a.hits,
      )
      .slice(0, 30);
    if (!rows.length)
      section.append(make('p', 'Aucune observation dans ce filtre.'));
    else {
      const list = make('ol', undefined, 'ranked'),
        max = Math.max(1, ...rows.map((r) => r.hits));
      rows.forEach((row) => {
        const li = make('li');
        li.append(
          make('span', row.label),
          make('strong', number.format(row.hits)),
          meter(
            row.hits,
            max,
            `${row.label} : ${number.format(row.hits)} requêtes`,
          ),
        );
        list.append(li);
      });
      section.append(list);
    }
    panels.append(section);
  }
}
function calendarRows(history) {
  const observed = new Map(history.days.map((row) => [row.date, row]));
  const start = atNoon(history.startDate).getTime();
  // UTC noon supplies stable civil dates on both Paris time changes.
  return Array.from({ length: historyLength }, (_, index) => {
    const date = new Date(start + index * dayMs).toISOString().slice(0, 10);
    return observed.get(date) ?? { date };
  });
}
function svgElement(tag, attributes) {
  const member = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes))
    member.setAttribute(key, value);
  return member;
}
function renderAnnualChart(history, scope, metric) {
  const chart = document.querySelector('#daily-chart');
  chart.replaceChildren();
  if (!history.days.length) {
    chart.append(make('p', 'Aucune observation pour les 365 derniers jours.'));
    return;
  }
  const maximum = Math.max(0, ...history.days.map((row) => row[scope][metric]));
  const figure = make('figure', undefined, 'annual-chart');
  // The actual figures and missing days are available in the monthly table.
  figure.setAttribute('aria-hidden', 'true');
  const scale = make('div', undefined, 'annual-scale');
  scale.append(make('span', compactNumber.format(maximum)), make('span', '0'));
  const plot = svgElement('svg', {
    viewBox: `0 0 ${historyLength} 100`,
    preserveAspectRatio: 'none',
    class: 'annual-plot',
    focusable: 'false',
  });
  calendarRows(history).forEach((row, index) => {
    const observed = row[scope];
    if (!observed) return;
    plot.append(
      svgElement('rect', {
        x: index,
        y: 0,
        width: 1,
        height: 100,
        class: 'annual-observed',
      }),
    );
    const value = observed[metric];
    const height = maximum > 0 ? Math.max(1, (100 * value) / maximum) : 1;
    plot.append(
      svgElement('rect', {
        x: index + 0.1,
        y: 100 - height,
        width: 0.8,
        height,
        class: value === 0 ? 'annual-zero' : 'annual-bar',
      }),
    );
  });
  const dates = make('div', undefined, 'annual-dates');
  dates.append(
    make('span', dateLabel(history.startDate)),
    make('span', dateLabel(history.endDate)),
  );
  const legend = make('figcaption', undefined, 'annual-legend');
  legend.append(
    make('span', 'Jour observé', 'legend-observed'),
    make('span', 'Jour sans donnée', 'legend-unobserved'),
  );
  figure.append(scale, plot, dates, legend);
  chart.append(figure);
}
function populateMonths(select, rows) {
  const selected = select.value;
  const months = [...new Set(rows.map(({ date }) => date.slice(0, 7)))];
  select.replaceChildren();
  for (const month of months) {
    const option = make('option', monthFormat.format(atNoon(`${month}-01`)));
    option.value = month;
    select.append(option);
  }
  if (months.includes(selected)) select.value = selected;
}
function renderDateTable(target, rows, scope, month) {
  const table = make('table', undefined, 'date-table');
  table.setAttribute('aria-label', monthFormat.format(atNoon(`${month}-01`)));
  const head = table.createTHead().insertRow();
  for (const label of ['Date', 'Uniques', 'Requêtes', 'Volume']) {
    const th = make('th', label);
    th.scope = 'col';
    head.append(th);
  }
  const body = table.createTBody();
  for (const row of rows) {
    if (!row.date.startsWith(month)) continue;
    const line = body.insertRow();
    const date = make('th');
    date.scope = 'row';
    const time = make('time', dateLabel(row.date));
    time.dateTime = row.date;
    date.append(time);
    line.append(date);
    const totals = row[scope];
    if (totals) {
      line.append(
        make('td', number.format(totals.profiles)),
        make('td', number.format(totals.hits)),
        make('td', byteLabel(totals.bytes)),
      );
    } else {
      const missing = make('td', 'Sans donnée', 'unobserved');
      missing.colSpan = 3;
      line.append(missing);
    }
  }
  target.replaceChildren(table);
}
const dailyMonth = document.querySelector('#daily-month');
const archiveMonth = document.querySelector('#archive-month');
function renderDailyMonth() {
  renderDateTable(
    document.querySelector('#daily-values'),
    calendarRows(snapshot.history).reverse(),
    currentScope(),
    dailyMonth.value,
  );
}
function renderArchiveMonth() {
  renderDateTable(
    document.querySelector('#archive-values'),
    [...snapshot.history.archived].sort(dateOrder),
    currentScope(),
    archiveMonth.value,
  );
}
function renderHistory(history, scope) {
  const total = history.days.length ? sumDays(history.days, scope) : null;
  renderMetrics(document.querySelector('#metrics'), total);
  const count = history.days.length;
  document.querySelector('#history-coverage').textContent =
    `${number.format(count)} ${count === 1 ? 'jour observé' : 'jours observés'} sur 365`;
  const dailyDetails = document.querySelector('#daily-details');
  dailyDetails.hidden = !history.days.length;
  if (!dailyDetails.hidden) {
    populateMonths(dailyMonth, calendarRows(history).reverse());
    renderDailyMonth();
  }
  const archived = [...history.archived].sort(dateOrder);
  document.querySelector('#archive-empty').hidden = archived.length > 0;
  document.querySelector('#archive-details').hidden = archived.length === 0;
  document.querySelector('#archive-period').textContent = archived.length
    ? periodLabel(archived.at(-1).date, archived[0].date)
    : '';
  if (archived.length) {
    populateMonths(archiveMonth, archived);
    renderArchiveMonth();
  }
}
function renderDailyChart() {
  const metric = currentMetric();
  const scope = currentScope();
  document.querySelector('#daily-title').textContent =
    metric === 'profiles' ? 'Visiteurs uniques par jour' : 'Requêtes par jour';
  if (snapshot.history) renderAnnualChart(snapshot.history, scope, metric);
  else renderLegacyDaily(snapshot[scope].panels.visitors, metric);
}
function renderCurrentReferrals() {
  const period = periodLabel(snapshot.firstDate, snapshot.lastDate);
  return renderReferrals(
    snapshot[currentScope()],
    snapshot.history ? `Journaux disponibles · ${period}` : period,
  );
}
let goaccessPage = 0;
const goaccessPageSize = 30;

function renderGoAccess(view) {
  renderMetrics(
    document.querySelector('#metrics'),
    { profiles: view.dailyProfiles, hits: view.requests, bytes: view.bytes },
    'Uniques cumulés par jour',
  );
  const key = goaccessPanel.value;
  const rows = [...view.panels[key]].sort((a, b) =>
    key === 'visitors'
      ? b.label.localeCompare(a.label)
      : key === 'visit_time'
        ? a.label.localeCompare(b.label)
        : b.hits - a.hits,
  );
  const first = goaccessPage * goaccessPageSize;
  const last = Math.min(rows.length, first + goaccessPageSize);
  document.querySelector('#goaccess-count').textContent = rows.length
    ? 'Entrées ' +
      number.format(first + 1) +
      ' à ' +
      number.format(last) +
      ' sur ' +
      number.format(rows.length)
    : 'Aucune observation dans ce filtre.';
  const tbody = document.querySelector('#goaccess-rows');
  tbody.replaceChildren(
    ...rows.slice(first, last).map((row) => {
      const tr = make('tr');
      const name = make(
        'th',
        key === 'visitors' ? dateLabel(row.label) : row.label,
      );
      name.scope = 'row';
      tr.append(
        name,
        make('td', number.format(row.hits)),
        make('td', number.format(row.profiles)),
        make('td', byteLabel(row.bytes)),
      );
      return tr;
    }),
  );
  document
    .querySelector('#goaccess-prev')
    .setAttribute('aria-disabled', String(goaccessPage === 0));
  document
    .querySelector('#goaccess-next')
    .setAttribute('aria-disabled', String(last === rows.length));
}

function render() {
  const data = snapshot;
  const stale = Date.now() - Date.parse(data.generatedAt) > 35 * 60000;
  const hasRaw = data.status === 'ready';
  const history = data.history;
  feedback.textContent = stale
    ? 'Ce rapport a plus de 35 minutes. Vérifier le service de génération avant de conclure sur le trafic récent.'
    : hasRaw
      ? ''
      : 'Collecte active : aucune requête analysable dans le journal dédié pour le moment.';
  const period = hasRaw
    ? periodLabel(data.firstDate, data.lastDate)
    : 'Aucune période observée';
  document.querySelector('#coverage').textContent =
    history && !goaccessPanel
      ? `365 jours · ${periodLabel(history.startDate, history.endDate)}`
      : period;
  document.querySelector('#generated-at').textContent =
    `Généré le ${new Date(data.generatedAt).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })} (Paris)`;
  if (goaccessPanel) {
    report.hidden = !hasRaw;
    if (hasRaw) renderGoAccess(data[currentScope()]);
    return;
  }
  report.hidden = !hasRaw && !history;
  if (report.hidden) return;
  report.toggleAttribute('data-history', !!history);
  report.toggleAttribute('data-raw', hasRaw);
  document.querySelector('#history-context').hidden = !history;
  document.querySelector('#archives').hidden = !history;
  document.querySelector('#referents').hidden = !hasRaw;
  document.querySelector('#raw-heading').hidden = !history || !hasRaw;
  document.querySelector('#panels').hidden = !hasRaw;
  document.querySelector('#raw-period').textContent = period;
  const scope = currentScope();
  displayedDay = parisToday();
  renderToday(data, displayedDay, scope, stale);
  document.querySelector('#period-title').textContent = history
    ? 'Cumul sur 365 jours'
    : 'Cumul de la période';
  document.querySelector('#period-note').hidden = !history;
  renderDailyChart();
  if (history) renderHistory(history, scope);
  else document.querySelector('#daily-details').hidden = true;
  if (!hasRaw) return;
  const view = data[scope];
  const sites = renderCurrentReferrals();
  renderRawPanels(view);
  if (!history) {
    renderMetrics(
      document.querySelector('#metrics'),
      { profiles: view.dailyProfiles, hits: view.requests, bytes: view.bytes },
      data.firstDate === data.lastDate
        ? `Uniques GoAccess du ${dateLabel(data.firstDate)}`
        : 'Cumul des uniques journaliers sur la période',
      sites,
    );
  }
}
async function load() {
  const button = document.querySelector('#refresh');
  button.disabled = true;
  try {
    const response = await fetch('report.json', {
      cache: 'no-store',
      credentials: 'same-origin',
      redirect: 'error',
    });
    if (!response.ok)
      throw Error(
        'Rapport indisponible. Vérifier la génération GoAccess et l’accès privé.',
      );
    const text = await response.text();
    if (text.length > 20 * 1024 * 1024) throw Error('Rapport trop volumineux.');
    snapshot = validate(JSON.parse(text));
    referralLimit = 20;
    goaccessPage = 0;
    render();
  } catch (error) {
    feedback.textContent =
      error instanceof Error ? error.message : 'Rapport indisponible.';
    report.hidden = true;
  } finally {
    button.disabled = false;
  }
}
document.querySelector('#refresh').addEventListener('click', load);
document.querySelector('#scope').addEventListener('change', () => {
  if (snapshot) {
    referralLimit = 20;
    goaccessPage = 0;
    render();
  }
});
if (goaccessPanel) {
  goaccessPanel.addEventListener('change', () => {
    goaccessPage = 0;
    render();
  });
  for (const [id, delta] of [
    ['goaccess-prev', -1],
    ['goaccess-next', 1],
  ]) {
    document.getElementById(id).addEventListener('click', (event) => {
      if (event.currentTarget.getAttribute('aria-disabled') === 'true') return;
      goaccessPage += delta;
      render();
    });
  }
} else {
  document.querySelector('#daily-metric').addEventListener('change', () => {
    if (!report.hidden) renderDailyChart();
  });
  document.querySelector('#referral-more').addEventListener('click', () => {
    referralLimit += 20;
    if (!report.hidden && snapshot.status === 'ready') renderCurrentReferrals();
  });
  dailyMonth.addEventListener('change', renderDailyMonth);
  archiveMonth.addEventListener('change', renderArchiveMonth);
  setInterval(() => {
    if (!report.hidden && parisToday() !== displayedDay) render();
  }, 60000);
}
// During an update, either private report can be absent until its package is installed.
for (const [id, path] of [
  ['google-report', 'google.html'],
  ['goaccess-report', 'goaccess.html'],
]) {
  const link = document.getElementById(id);
  if (!link) continue;
  fetch(path, {
    method: 'HEAD',
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
  })
    .then((response) => {
      if (
        response.ok &&
        response.headers.get('Content-Type')?.startsWith('text/html')
      )
        link.hidden = false;
    })
    .catch(() => {});
}
load();
