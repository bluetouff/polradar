import { escapeHtml as e } from './escape-html.mjs';
import { labelPeriod, observationFlag, printedNumber } from './economy.mjs';
import { ballotDots } from './legislative-votes.mjs';

const number = (value) => value.toLocaleString('fr-FR');
const tileFocus = {
  comparer: 'Candidats',
  'temps-de-parole': 'Médias',
  studio: 'Séries Eurostat',
};

const radar = `<svg class="atlas-art atlas-radar" viewBox="0 0 1200 630" aria-hidden="true">
  <g fill="none" stroke="currentColor">
    <g opacity=".36"><circle cx="912" cy="324" r="115"/><circle cx="912" cy="324" r="155"/>
      <circle cx="912" cy="324" r="199"/><circle cx="912" cy="324" r="246"/></g>
    <g opacity=".22"><circle cx="912" cy="324" r="310"/><circle cx="912" cy="324" r="394"/>
      <circle cx="912" cy="324" r="485"/><circle cx="912" cy="324" r="602"/></g>
    <circle cx="912" cy="324" r="211" stroke-width="8" stroke-dasharray="1 21" opacity=".23"/>
    <path d="M0 324H1200M912 0V630" stroke-dasharray="2 7" opacity=".29"/>
    <path d="M980 88a246 246 0 0 1 159 141" stroke-width="2" opacity=".7"/>
    <path d="M1095 401a199 199 0 0 1-77 91" class="atlas-signal" stroke-width="2.4" opacity=".78"/>
  </g><path d="M912 324 980 88a246 246 0 0 1 159 141Z" fill="currentColor" opacity=".1"/>
</svg>`;

function picture(draw, viewBox, className) {
  return `<svg class="atlas-picture ${className}" viewBox="${viewBox}" aria-hidden="true">${draw}</svg>`;
}

function artwork(g, illustration) {
  switch (g.kind) {
    case 'portrait':
      return g.photo
        ? `<img class="atlas-art atlas-portrait${g.photo.preserveOriginal ? ' atlas-portrait-original' : ''}" src="/assets/portraits/${e(g.photo.file)}" alt="">${g.photo.preserveOriginal ? '' : '<span class="atlas-art atlas-portrait-veil"></span>'}`
        : picture(
            '<path d="M23 51V28a16 16 0 0 1 32 0v23M18 53h42M39 35a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm-13 12c0-10 26-10 26 0"/>',
            '0 0 76 72',
            'atlas-symbol',
          );
    case 'home':
      return '<div class="atlas-art atlas-home-art"></div>';
    case 'departments':
      return picture(
        g.paths.map((path) => `<path d="${e(path)}"/>`).join(''),
        '0 0 520 410',
        'atlas-geography',
      );
    case 'map':
      return picture(
        `<path d="${e(g.path)}"/>` +
          g.points
            .map(
              ({ x, y }) =>
                `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4.6" class="atlas-signal-dot"/>`,
            )
            .join(''),
        '26 24 472 450',
        'atlas-geography',
      );
    case 'series':
      return seriesArt(g.observations);
    case 'vote': {
      const seats = ballotDots(g.ballot);
      return picture(
        seats.dots
          .map((dot) => `<circle cx="${dot.x}" cy="${dot.y}" r="2.85"/>`)
          .join(''),
        `0 0 ${seats.width} ${seats.height}`,
        'atlas-seats',
      );
    }
    case 'party-plane':
      return picture(
        '<path d="M25 25V241H410M25 133H410M218 25V241"/>' +
          g.parties
            .map(
              ({ x, y }) =>
                `<circle cx="${(25 + x * 38).toFixed(2)}" cy="${(241 - y * 21.6).toFixed(2)}" r="6" class="atlas-signal-dot"/>`,
            )
            .join(''),
        '0 0 435 266',
        'atlas-party-plane',
      );
    default:
      return g.kind === 'document'
        ? picture(
            illustration.map((path) => `<path d="${path}"/>`).join(''),
            '0 0 64 64',
            'atlas-symbol',
          )
        : '';
  }
}

function seriesArt(rows) {
  const values = rows.flatMap(([, value]) =>
    value === null ? [] : [Number(value)],
  );
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const points = rows.map(([, value], index) =>
    value === null
      ? null
      : [
          74 + (index * 1052) / (rows.length - 1),
          526 - ((Number(value) - min) / range) * 112,
        ],
  );
  const trace = points
    .map((point, index) => {
      const previous = points[index - 1];
      if (!point || !previous) return '';
      const flags = rows[index][2] ?? '';
      if (flags.includes('b')) return '';
      const dashed = /[ep]/u.test(flags) ? ' class="atlas-estimate"' : '';
      return `<path d="M${previous.map((n) => n.toFixed(2)).join(' ')}L${point.map((n) => n.toFixed(2)).join(' ')}"${dashed}/>`;
    })
    .join('');
  const [x, y] = points.findLast(Boolean);
  return `<svg class="atlas-art atlas-series-plot" viewBox="0 0 1200 630" aria-hidden="true">
    <path d="M74 414H1126M74 470H1126M74 526H1126" opacity=".23" stroke-width="1"/>
    ${trace}<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="5" class="atlas-signal-dot"/>
  </svg>`;
}

function factFor(card) {
  const g = card.graphic;
  if (card.id === 'retraites-droit')
    return {
      label: 'Âge légal · régime général',
      value: g.rows[0].value,
      unit: 'ans',
      context: 'Nés en 1969 ou après',
    };
  if (card.id === 'sondages')
    return {
      label: 'Scénarios documentés',
      value: number(g.rows.reduce((total, row) => total + row.value, 0)),
      context: 'Corpus Polradar',
    };
  if (g.kind === 'series' && g.latest) {
    const [, value, flag] = g.latest;
    const qualification = observationFlag(flag ?? '');
    const basis = g.basis
      ? g.basis[0].toLocaleUpperCase('fr-FR') + g.basis.slice(1)
      : 'Dernière observation';
    return {
      label: basis,
      value: printedNumber(value),
      unit: g.unit,
      context: [g.period, qualification].filter(Boolean).join(' · '),
    };
  }
  if (g.kind === 'tiles' && g.rows.length) {
    const row =
      g.rows.find(({ label }) => label === tileFocus[card.id]) ?? g.rows[0];
    return { label: row.label, value: row.value };
  }
  if (g.kind === 'bars' && g.rows.length) {
    const [row] = g.rows;
    const unit =
      card.id === 'electricite-taxes'
        ? '€ TTC'
        : card.id === 'simulateur-budgetaire'
          ? '% du PIB'
          : '';
    return {
      label: row.label,
      value: number(row.value),
      unit,
      context: g.unit,
    };
  }
  if (g.kind === 'people')
    return { label: 'Candidatures recensées', value: number(g.total) };
  if (g.kind === 'finance')
    return {
      label: 'Économies annoncées',
      value: number(g.total / 1e9),
      unit: 'Md€',
      context: 'David Lisnard · par an à terme',
    };
  if (g.kind === 'timeline' && card.id === 'evolution')
    return {
      label: 'SMIC mensuel net proposé',
      value: g.rows.at(-1).value,
      context: 'J.-L. Mélenchon · campagne 2027',
    };
  if (g.kind === 'vote')
    return {
      label: 'Votes pour',
      value:
        g.ballot.tally.for === null ? 'Non publié' : number(g.ballot.tally.for),
      context: `Scrutin n° ${g.ballot.number} · Assemblée nationale`,
    };
  return null;
}

function renderFact(fact, tight) {
  if (!fact) return '';
  const compact =
    fact.value.length > 7 ||
    (fact.unit?.length ?? 0) > 4 ||
    (tight && fact.label.length + (fact.context?.length ?? 0) > 45);
  return `<aside class="atlas-fact${compact ? ' compact' : ''}"><p class="atlas-label">${e(fact.label)}</p>
    <p class="atlas-value">${e(fact.value)}${fact.unit ? `<span class="atlas-unit">${e(fact.unit)}</span>` : ''}</p>
    ${fact.context ? `<p class="atlas-context">${e(fact.context)}</p>` : ''}</aside>`;
}

function portraitCredit(photo) {
  const author =
    photo.license === 'Licence Ouverte 1.0' && photo.year
      ? `${photo.author} · ${photo.year}`
      : photo.author;
  const attribution = author.endsWith('non indiqué')
    ? ''
    : `Photo : ${author}${photo.preserveOriginal ? '' : ' · adaptée'}`;
  const license = photo.shareAlike
    ? `Carte ${photo.license} · ${photo.licenseUrl}`
    : !photo.preserveOriginal && photo.licenseUrl
      ? photo.license
      : '';
  return `${attribution ? `<span>${e(attribution)}</span>` : ''}${license ? `<span>${e(license)}</span>` : ''}<span>polradar.fr/credits-photos/#${e(photo.candidate)}</span>`;
}

export function atlasImageHtml(card, logo, illustration) {
  const g = card.graphic;
  const retirement = card.id === 'retraites-droit';
  const fact = factFor(card);
  const title = retirement ? 'Retraites' : card.title.replaceAll('\n', ' ');
  const displayTitle =
    g.kind === 'portrait' ? title.replaceAll('-', '‑') : title;
  const maxWordLength = g.kind === 'portrait' ? 12 : 14;
  const compactTitle =
    title.length > 31 ||
    title.split(/\s+/u).some((word) => word.length > maxWordLength);
  const category = retirement
    ? 'Comparateur'
    : card.id === 'territoires'
      ? 'Territoires'
      : card.kicker;
  const subtitle = retirement
    ? 'Ce qui changerait'
    : g.kind === 'portrait'
      ? card.description
      : '';
  const seriesStart =
    g.kind === 'series' && g.observations.length
      ? labelPeriod(g.observations[0][0])
      : '';
  const description = retirement
    ? 'Droit en vigueur et propositions'
    : g.kind === 'portrait'
      ? 'Présidentielle 2027'
      : card.id === 'territoires'
        ? 'Logement, santé et participation'
        : g.kind === 'series'
          ? seriesStart || 'France · Eurostat'
          : g.kind === 'vote'
            ? g.ballot.shortTitle
            : card.description;
  const credit =
    g.kind === 'portrait' && g.photo
      ? portraitCredit(g.photo)
      : g.kind === 'departments'
        ? 'Contours administratifs · Etalab'
        : g.kind === 'series' && g.latest
          ? e(`France · Eurostat · ${g.period}`)
          : '';
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=1200"><link rel="stylesheet" href="/atlas.css"><title>${e(title)}</title></head>
  <body class="palette-${e(card.palette)}"><article class="og-card atlas-${e(g.kind)}${retirement ? ' atlas-retirement' : ''}">
    ${artwork(g, illustration)}${radar}
    <header><span class="atlas-brand">${logo}</span><p class="atlas-kicker">${e(category)}</p></header>
    <main>
      <div class="atlas-intro"><h1${compactTitle ? ' class="long"' : ''}>${e(displayTitle)}</h1>${subtitle ? `<p class="atlas-subtitle">${e(subtitle)}</p>` : ''}</div>
      ${renderFact(fact, g.kind === 'series')}
    </main>
    <footer><p class="og-description">${e(description)}</p>${credit ? `<p class="atlas-credit">${credit}</p>` : ''}</footer>
  </article></body></html>`;
}
