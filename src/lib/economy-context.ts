import { budget, type Candidate, type Measure } from './data';
import accounts from '../data/economy-accounts.json';
import { statements } from './economy-data';
import { englishEconomicStatement } from './english-economic-statements';
import { englishPolicy } from './english';

type AccountsCard = 'hundred' | 'perspectives';

// An explicit editorial link to a record, never a match on a keyword or party.
const proposals = new Map<string, AccountsCard>([
  ['retailleau-trajectoire-depenses-2032', 'hundred'],
  [
    'becht-appliquer-au-depart-un-abattement-de-3-sur-toutes-les-depenses-publiques',
    'hundred',
  ],
  ['riner-reorienter-depenses-publiques', 'hundred'],
  ['durif-associer-citoyens-aux-priorites-budgetaires', 'hundred'],
  ['branco-voie-tracer-depenses-publiques-blockchain', 'hundred'],
  ['franck-mesure-2000', 'hundred'],
  ['raeymaekers-reduire-depenses', 'hundred'],
  ['barthassarady-controle-depenses', 'hundred'],
  ['baramoto-reduire-depenses-agences', 'hundred'],
  ['biaut-t08-p476', 'hundred'],
  ['philippe-fiscalite-1', 'perspectives'],
  ['attal-deficit-sous-trois-pour-cent', 'perspectives'],
  ['villepin-objectif-deficit', 'perspectives'],
  ['platret-dette-sous-cent-pib', 'perspectives'],
  ['bonnal-dette-travail-innovation', 'perspectives'],
  ['marchal-stabiliser-puis-reduire-ratio-dette-pib', 'perspectives'],
  ['hatchikian-loi-annuelle-souverainete-budgetaire', 'perspectives'],
  ['brant-trajectoire-deficit-dette', 'perspectives'],
  ['zieba-priorite-dette', 'perspectives'],
  ['tonin-auditer-dette-publique', 'perspectives'],
  ['tinland-annulation-dette-interets', 'perspectives'],
  ['lalanne-supprimer-dette-par-souverainete-monetaire', 'perspectives'],
  ['melenchon-budget-2027-reduire-deficit-de-24-7-milliards', 'perspectives'],
]);

const quotes = new Map([
  ['labib', 'labib-depenses-publiques-2025'],
  ['lisnard', 'lisnard-dette-publique-t1-2026'],
  ['lepen', 'lepen-depenses-retraite-2025'],
  ['zemmour', 'zemmour-emploi-jeunes-t3-2026'],
  ['polony', 'polony-jeunes-neet-reunion-2025'],
  ['herlin', 'herlin-prelevements-obligatoires-2025'],
]);

const briefs = new Map<string, AccountsCard>([
  ['bercy-mission-economistes-deficit-presidentielle-2027', 'hundred'],
  ['cese-convention-finances-publiques', 'hundred'],
  ['bnp-paribas-programmes-budget-retraites', 'perspectives'],
  ['dette-oat-adjudication-decembre-2026', 'perspectives'],
  ['riner-site-campagne-30-novembre', 'perspectives'],
]);

function datedClaim(candidate: string, id: string, published?: string) {
  const row = statements.find((item) => item.id === id);
  if (
    !row ||
    row.candidate !== candidate ||
    !row.statement.date ||
    !row.reference.date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(row.statement.date) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(row.reference.date) ||
    row.reference.date >= row.statement.date ||
    (published && row.statement.date > published) ||
    !['comparable', 'arrondi'].includes(row.assessment) ||
    !['%', '% du PIB', 'Md€'].includes(row.unit)
  )
    return;
  const en = englishEconomicStatement(row);
  if (!en) return;
  return { kind: 'speech' as const, row, en };
}

export type DatedClaim = NonNullable<ReturnType<typeof datedClaim>>;
export type QuotedStatement = Pick<DatedClaim, 'row' | 'en'>;
export type EconomyContext =
  | DatedClaim
  | {
      kind: AccountsCard;
      proposal?: { href: string; title: string };
    };

export function candidateEconomy(
  candidate: Candidate,
  records: Measure[],
  language: 'fr' | 'en',
): EconomyContext | undefined {
  if (candidate.withdrawnOn) return;
  const id = quotes.get(candidate.id);
  if (id) return datedClaim(candidate.id, id);
  for (const record of records) {
    const kind = proposals.get(record.id);
    if (
      !kind ||
      record.candidate !== candidate.id ||
      !['campagne', 'orientation'].includes(record.scope)
    )
      continue;
    const en = englishPolicy(record);
    if (!en.recordHref) continue;
    const proposal =
      language === 'en'
        ? { href: en.recordHref, title: en.title }
        : { href: '/mesures/' + record.id + '/', title: record.title };
    return { kind, proposal };
  }
}

export function briefEconomy(
  id: string,
  candidates: string[],
  published: string,
): EconomyContext | undefined {
  if (id === 'lepen-retraites-premier-emploi' && candidates.includes('lepen'))
    return datedClaim('lepen', 'lepen-depenses-retraite-2025', published);
  const kind = briefs.get(id);
  if (kind && accounts.published <= published && budget.published <= published)
    return { kind };
}
