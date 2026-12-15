import { escapeHtml } from './escape-html.mjs';
import {
  type Sru,
  type TerritoryLanguage,
  sruSource,
  sruPage,
  sruRateValue,
} from './dossiers-territoriaux';
import { sruReading } from './sru-result';
import { communeCode } from './communes.mjs';

export function sruPicture(
  name: string,
  code: string,
  row: Sru,
  language: TerritoryLanguage = 'fr',
) {
  if (!communeCode.test(code)) throw Error('Code communal invalide');
  const t = (fr: string, en: string) => (language === 'en' ? en : fr);
  const reading = sruReading(row, language);
  const title = t('Logement social · ', 'Social housing · ') + name;
  const stock =
    row.inventory === null
      ? t('Inventaire non chiffré', 'Stock not reported')
      : row.inventory.toLocaleString(t('fr-FR', 'en-GB')) +
        t(' logements sociaux', ' social dwellings');
  const targetLabel =
    row.inScope && !reading.exempt
      ? t('Objectif', 'Target')
      : t('Seuil indiqué', 'Listed threshold');
  const value = sruRateValue(row.rate);
  const gap = value === null ? 0 : Math.round((value - row.target) * 100) / 100;
  const diff = Math.abs(gap).toLocaleString(t('fr-FR', 'en-GB'), {
    maximumFractionDigits: 2,
  });
  const comparison =
    value !== null && value > 100
      ? t('Taux atypique publié', 'Unusual reported rate')
      : reading.exempt
        ? t('Exemption 2026 à 2028', 'Exempt in 2026–2028')
        : reading.scale && gap !== 0
          ? (gap > 0 ? '+' : '−') + diff + (Math.abs(gap) >= 2 ? ' pts' : ' pt')
          : reading.status;
  const alt = [
    title + ' (' + code + ')',
    t('Inventaire au 1er janvier 2025', 'Inventory on 1 January 2025'),
    reading.rate,
    stock,
    reading.targetLabel + ' ' + reading.target,
    comparison,
  ].join(' · ');
  const nameSize = Math.min(32, Math.floor(535 / Math.max(1, name.length)));
  const scale = reading.scale;
  const axis = scale
    ? `
    <rect x="26" y="207" width="548" height="13" rx="3" fill="#d3e1e3"/>
    <rect x="26" y="207" width="${(5.48 * scale.width).toFixed(2)}" height="13" rx="3" fill="#216761"/>
    <path d="M${26 + 5.48 * scale.marker} 199v29" stroke="#a34538" stroke-width="4"/>
    <text x="26" y="246" font-size="16">0${t(' %', '%')}</text>
    <text x="574" y="246" text-anchor="end" font-size="16">${scale.end}</text>
  `
    : '';
  const header = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 320" width="600" height="320" role="img" aria-labelledby="t d">
    <title id="t">${escapeHtml(title)}</title>
    <desc id="d">${escapeHtml(alt)}</desc>`;
  const drawing = `
    <defs>
      <pattern id="windows" width="15" height="17" patternUnits="userSpaceOnUse">
        <path d="M4 3h7v10H4Z" fill="#fffdf8"/>
      </pattern>
    </defs>
    <rect width="600" height="320" fill="#f4f9f9"/>
    <g aria-hidden="true">
      <circle cx="488" cy="79" r="52" fill="#a34538"/>
      <path d="M422 155V68l35-17v104M503 155V41l23-12v126" fill="#cddfe0"/>
      <path d="M457 51h44v104h-44ZM526 29h45v126h-45Z" fill="#527f88"/>
      <path d="M461 65h36v83h-36ZM530 43h37v105h-37Z" fill="url(#windows)"/>
      <path d="M395 155V99l29-21v77M473 155v-40l21-20v60" fill="#a5bdb4"/>
      <path d="M424 78h39v77h-39ZM494 95h49v60h-49Z" fill="#173746"/>
      <path d="M427 84h33v68h-33ZM496 101h44v51h-44Z" fill="url(#windows)"/>
      <path d="M371 155h208" stroke="#527f88" stroke-width="2"/>
    </g>
    <g font-family="system-ui,sans-serif" fill="#183540">
      <text x="26" y="33" font-size="16" fill="#193744">${t('LOGEMENT SOCIAL', 'SOCIAL HOUSING')} · INSEE ${code}</text>
      <text x="26" y="74" font-size="${nameSize}" font-weight="650">${escapeHtml(name)}</text>
      <text x="24" y="130" font-size="${reading.exact ? 53 : 26}" font-weight="700" fill="#193744">${escapeHtml(reading.rate)}</text>
      <text x="26" y="156" font-size="17">${t('Résidences principales · inventaire 2025', 'Main residences · 2025 inventory')}</text>
      <text x="26" y="191" font-size="19" font-weight="600" fill="#94481e">${targetLabel} ${escapeHtml(reading.target)}</text>
      ${axis}
      <text x="${scale ? 574 : 26}" text-anchor="${scale ? 'end' : 'start'}" y="${scale ? 191 : 229}" font-size="18">${escapeHtml(comparison)}</text>
      <text x="26" y="274" font-size="20" font-weight="600">${escapeHtml(stock)}</text>
      <text x="26" y="301" font-size="16" fill="#405b60">${t('Ministère du Logement · inventaire SRU', 'Ministry of Housing · SRU inventory')}</text>
      <text x="574" y="301" text-anchor="end" font-size="21" font-weight="700">polradar<tspan fill="#a34538">.</tspan></text>
    </g>
  </svg>`;
  return {
    svg: header + drawing,
    alt,
  };
}
export function sruImageUrl(svg: string) {
  const bytes = new TextEncoder().encode(svg);
  return (
    'data:image/svg+xml;base64,' +
    btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
  );
}
export function sruEmbedCode(
  name: string,
  code: string,
  data: Sru,
  language: TerritoryLanguage = 'fr',
) {
  const english = language === 'en';
  const { svg, alt } = sruPicture(name, code, data, language);
  return (
    '<figure>\n  <img src="' +
    sruImageUrl(svg) +
    '" width="600" height="320" style="max-width:100%;height:auto" alt="' +
    escapeHtml(alt) +
    '">\n  <figcaption><a href="https://polradar.fr' +
    (english ? '/en/local-indicators/' : sruPage) +
    '#commune=' +
    code +
    '" rel="noreferrer">Polradar · ' +
    escapeHtml(name) +
    '</a> · <a href="' +
    sruSource +
    '" rel="noreferrer">' +
    (english
      ? 'Ministry of Housing inventory'
      : 'Inventaire du ministère du Logement') +
    '</a></figcaption>\n</figure>'
  );
}
