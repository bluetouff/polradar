import accounts from '../data/economy-accounts.json' with { type: 'json' };
import budget from '../data/budget.json' with { type: 'json' };

// Insee 3.201, rows 27, 58 and 66. Work in €100,000 units, the table's
// precision, and round once at the end so the two shares add up to €100.
// A surplus would call for a different breakdown, never a negative slice.
export function perHundred({ spending, revenue, balance }) {
  const amounts = [spending, revenue, balance];
  if (
    !amounts.every(
      (value) =>
        Number.isFinite(value) &&
        Number.isSafeInteger(Math.round(value * 10000)) &&
        Math.abs(value * 10000 - Math.round(value * 10000)) < 1e-6,
    ) ||
    spending <= 0 ||
    revenue < 0 ||
    balance > 0
  )
    throw Error('Montants de financement invalides.');
  const [total, receipts, net] = amounts.map((value) =>
    Math.round(value * 10000),
  );
  if (
    total <= 0 ||
    !Number.isSafeInteger(receipts * 10000) ||
    receipts - total !== net
  )
    throw Error('Le solde ne correspond pas aux recettes moins les dépenses.');
  const cents = Math.round((10000 * receipts) / total);
  return { covered: cents / 100, gap: (10000 - cents) / 100 };
}

export const accountYears = [...budget.history, budget].map((row, index) => {
  const amounts = accounts.years[index];
  if (
    accounts.sector !== 'S13' ||
    accounts.unit !== 'Md€' ||
    budget.unit !== '% du PIB' ||
    accounts.years.length !== budget.history.length + 1 ||
    row.year !== 2020 + index ||
    budget.year !== 2025 ||
    accounts.published !== budget.published ||
    row.year !== amounts?.year
  )
    throw Error('Vérifier le millésime et le périmètre des comptes publics.');
  return { ...row, amounts, ...perHundred(amounts) };
});

// Two releases of the same annual Maastricht figures. Keep the vintages
// separate from today's accounts and from the dates of our own snapshots.
const fiscalReleases = [
  {
    date: '2026-03-27',
    url: 'https://www.insee.fr/fr/statistiques/8956575',
    'dette-publique': '115.6',
    'solde-public': '5.1',
  },
  {
    date: '2026-05-29',
    url: 'https://www.insee.fr/fr/statistiques/8997691',
    'dette-publique': '115.7',
    'solde-public': '5.1',
  },
];

const debateIndicators = {
  'mercier-dette-2025': 'dette-publique',
  'juvin-deficit-2025': 'solde-public',
};
export const debateClaims = Object.keys(debateIndicators);

// The speech timeline uses the releases available at the debate. The other
// two cards also need the later annual accounts to be public at the cutoff.
export function radarClaimAvailable(row, asOf) {
  const day = row.statement.date;
  const reference = row.reference.date;
  if (
    !day ||
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    day > asOf ||
    !reference ||
    reference >= day.slice(0, reference.length) ||
    row.unit !== '% du PIB' ||
    !row.period.includes(String(budget.year))
  )
    return false;
  if (row.id === 'labib-depenses-publiques-2025')
    return (
      row.indicatorId === 'depenses-publiques' &&
      row.assessment === 'comparable' &&
      budget.published <= asOf
    );
  if (!debateClaims.includes(row.id)) return false;
  const { releases } = fiscalTimeline(row);
  return (
    releases.every(({ date }) => date <= asOf) &&
    (row.id === 'mercier-dette-2025' || budget.published <= asOf)
  );
}

export function fiscalTimeline(claim) {
  const key = claim.indicatorId;
  if (
    !debateClaims.includes(claim.id) ||
    claim.statement.date !== '2026-06-09' ||
    claim.unit !== '% du PIB' ||
    !claim.period.includes('2025') ||
    key !== debateIndicators[claim.id] ||
    !['comparable', 'revision'].includes(claim.assessment)
  )
    throw Error('Déclaration hors du débat sur les comptes de 2025.');
  const releases = fiscalReleases.map(({ date, url, ...figures }) => ({
    date,
    url,
    value: figures[key],
  }));
  const [first, latest] = releases;
  if (
    first.date >= latest.date ||
    latest.date >= claim.statement.date ||
    latest.url !== claim.reference.url ||
    ![latest.date, latest.date.slice(0, 7)].includes(claim.reference.date) ||
    latest.value !== claim.observed ||
    (claim.assessment === 'revision' &&
      (first.url !== claim.priorReference?.url ||
        first.date !== claim.priorReference?.date))
  )
    throw Error(
      'Vérifier les publications disponibles le jour de la déclaration.',
    );
  return {
    releases,
    matches: claim.claimed === latest.value,
    previousEstimate:
      claim.claimed === first.value && first.value !== latest.value,
  };
}
