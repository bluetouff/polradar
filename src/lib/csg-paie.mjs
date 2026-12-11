import { escapeHtml } from './escape-html.mjs';

export const salaryLaw =
  'https://www.service-public.gouv.fr/particuliers/vosdroits/F2971?quest6=0';
export const salaryPage = '/questions/fiscalite-csg-salaires/';
export const salaryImage = '/graphiques/csg.svg';
export const euro = (cents, language = 'fr') =>
  new Intl.NumberFormat(language === 'en' ? 'en-GB' : 'fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);

// Four monthly social-security ceilings for one ordinary salary paid twelve times.
export const salaryExampleLimit = 4 * 4005 * 100;
export const salaryCsgRates = {
  baseBasisPoints: 9825,
  deductiblePermille: 68,
  otherPermille: 24,
};
export function monthlyCsg2026(gross) {
  const { baseBasisPoints, deductiblePermille, otherPermille } = salaryCsgRates;
  if (
    !Number.isSafeInteger(gross) ||
    gross < 0 ||
    gross > Math.floor((Number.MAX_SAFE_INTEGER - 500) / deductiblePermille)
  )
    throw RangeError('Salaire hors plage de calcul');
  const capped = Math.min(gross, salaryExampleLimit);
  const base =
    Math.floor((capped * baseBasisPoints + 5000) / 10000) + (gross - capped);
  const deducted = Math.floor((base * deductiblePermille + 500) / 1000);
  const other = Math.floor((base * otherPermille + 500) / 1000);
  return { gross, base, deducted, other, total: deducted + other };
}
export function csgExample(gross) {
  if (gross > salaryExampleLimit)
    throw RangeError('Hors du cas de paie décrit');
  return monthlyCsg2026(gross);
}

export function salaryCents(input, language = 'fr') {
  if (typeof input !== 'string' || input.length > 24) return null;
  const pattern =
    language === 'en'
      ? /^(0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+)(?:\.(\d{1,2}))?$/u
      : /^(0|[1-9]\d*|[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+)(?:[,.](\d{1,2}))?$/u;
  const match = pattern.exec(input.trim());
  if (!match) return null;
  const amount =
    Number(match[1].replace(/[, \u00a0\u202f]/gu, '')) * 100 +
    Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(amount) &&
    amount <=
      Math.floor(
        (Number.MAX_SAFE_INTEGER - 500) / salaryCsgRates.deductiblePermille,
      )
    ? amount
    : null;
}
export const payrolls = [200000, 300000, 400000].map(csgExample);
export function salaryGraphic(language = 'fr') {
  const english = language === 'en';
  const t = (fr, en) => (english ? en : fr);
  const display = (amount) => euro(amount, language);
  const width = 600,
    height = 378;
  const title = t(
    'La CSG sur trois salaires bruts',
    'CSG on three gross salaries',
  );
  const alt =
    t(
      'CSG mensuelle sur un salaire ordinaire en 2026. ',
      'Monthly CSG on standard employment income in 2026. ',
    ) +
    payrolls
      .map(
        (p) => display(p.gross) + t(' bruts : ', ' gross: ') + display(p.total),
      )
      .join(t(' ; ', '; ')) +
    '.';
  const max = payrolls.at(-1).total;
  const rows = payrolls
    .map((p, i) => {
      const y = 118 + i * 58,
        w = (p.total / max) * 256,
        d = (p.deducted / max) * 256;
      return (
        '<text x="28" y="' +
        y +
        '" fill="#183241" font-size="21">' +
        display(p.gross) +
        '</text><rect x="171" y="' +
        (y - 15) +
        '" width="' +
        w.toFixed(2) +
        '" height="16" rx="2" fill="#b46538"/><rect x="171" y="' +
        (y - 15) +
        '" width="' +
        d.toFixed(2) +
        '" height="16" rx="2" fill="#21777f"/><text x="565" y="' +
        y +
        '" text-anchor="end" font-size="21" fill="#123943">' +
        display(p.total) +
        '</text>'
      );
    })
    .join('');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 378" width="600" height="378" role="img" aria-labelledby="title desc"><title id="title">' +
    title +
    '</title><desc id="desc">' +
    escapeHtml(alt) +
    '</desc><rect width="600" height="378" rx="16" fill="#edf4f3"/><g font-family="system-ui,sans-serif"><text x="28" y="42" font-size="26" font-weight="600" fill="#123541">' +
    title +
    '</text><g fill="#405968" font-size="15"><text x="28" y="78">' +
    t('Brut mensuel', 'Gross monthly pay') +
    '</text><text x="565" y="78" text-anchor="end">' +
    t('CSG prélevée', 'CSG withheld') +
    '</text></g>' +
    rows +
    '<rect x="28" y="266" width="13" height="13" fill="#21777f"/><text x="48" y="278" font-size="15">' +
    t('Déductible du revenu imposable', 'Deductible from taxable income') +
    '</text><rect x="350" y="266" width="13" height="13" fill="#b46538"/><text x="370" y="278" font-size="15">' +
    t('Non déductible', 'Non-deductible') +
    '</text><path d="M28 300H572" stroke="#b9cdcd"/><g fill="#354f5c" font-size="15"><text x="28" y="327">' +
    t(
      'CSG de 9,2 % sur 98,25 % du brut. Hors CRDS et compléments.',
      'CSG at 9.2% on 98.25% of gross pay. Excludes CRDS and extras.',
    ) +
    '</text><text x="28" y="354">' +
    t(
      'Source : Service Public · règles 2026 · Polradar, 23 novembre 2026.',
      'Source: Service Public · 2026 rules · Polradar, 23 November 2026.',
    ) +
    '</text></g></g></svg>';
  return {
    svg,
    width,
    height,
    title,
    alt,
    dateLabel: t('23 novembre 2026', '23 November 2026'),
    sources: [
      {
        label: t(
          'Service Public · CSG sur les salaires',
          'Service Public · CSG on pay',
        ),
        url: salaryLaw,
      },
    ],
    page: salaryPage,
  };
}
