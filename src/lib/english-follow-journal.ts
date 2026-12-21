import { historyPath } from './selection-links.mjs';
import { englishDocumentAuthor } from './english-document-author.mjs';
import agendaCopy from '../data/english-agenda.json';
import { agendaDateLabel } from './campaign-visuals-view.mjs';
import { measureById, versions } from './data';
import {
  englishDocumentDate,
  englishPolicyVersion,
  englishScope,
} from './english';
import {
  englishPolicyFields,
  englishText,
  originalText,
  type LocalText,
} from './english-policy-fields';
import { englishProgrammeTracks } from './english-programme-evolution';
import { programmeEdition } from './english-programme-editions';
import {
  englishBallot,
  englishChambers,
  englishVoteCases,
  type EnglishBallot,
} from './english-votes';
import { followEvidence } from './follow-changes.mjs';
import { snapshotLabels } from './follow-measures.mjs';
import type { Change, ChangeState } from './follow-view';
import { proposalTracks } from './proposal-data';
import { sourceTitle } from './english-source-titles';
import { agenda } from './visual-data';

type Field = ChangeState['fields'][number];
const versionById = new Map(versions.map((v) => [v.id, v]));
const keysByLabel = new Map(
  Object.entries(snapshotLabels).map(([key, label]) => [
    label,
    key as keyof typeof snapshotLabels,
  ]),
);
const englishVotes = new Set(englishVoteCases.map(({ id }) => id));
const agendaIds = new Set(agenda.events.map(({ id }) => id));
const tracks = new Map(proposalTracks.map((track) => [track.id, track]));
const englishTracks = new Map(
  englishProgrammeTracks.map((track) => [track.id, track]),
);
const labels: Record<string, string> = {
  Intitulé: 'Title',
  Statut: 'Status',
  'Rendez-vous': 'When',
  Lieu: 'Venue',
  'Position au scrutin': 'Vote',
  'Groupe lors du vote': 'Group at the time',
  Document: 'Document',
  Proposition: 'Proposal',
  Périmètre: 'Scope',
  Attribution: 'Attribution',
};
const agendaStatuses: Record<string, string> = {
  Annoncé: 'Announced',
  Tenu: 'Took place',
  Annulé: 'Cancelled',
  'Lieu non précisé': 'Venue unspecified',
};
const voteChoices: Record<string, string> = {
  'Pour le texte': 'For the text',
  'Contre le texte': 'Against the text',
  'Pour la motion': 'For the motion',
  'Contre la motion': 'Against the motion',
  'Pour l’article': 'For the article',
  'Contre l’article': 'Against the article',
  'Pour l’amendement': 'For the amendment',
  'Contre l’amendement': 'Against the amendment',
  'Pour la déclaration': 'For the statement',
  'Contre la déclaration': 'Against the statement',
  Abstention: 'Abstained',
  'Non-votant indiqué': 'Recorded as not voting',
  'Députés non inscrits': 'Non-attached members',
};
const scopeTexts: Record<string, string> = {
  'Salariés au SMIC': 'Employees on the statutory minimum wage',
  'Salariés rémunérés au SMIC': 'Employees on the statutory minimum wage',
  'De 18 ans à la retraite, selon le programme abrégé':
    'From age 18 to retirement, according to the abridged programme',
  'Chaque personne ; montant cité pour une personne seule':
    'Everyone. The quoted amount applies to a single person.',
  'Train de vie de l’État ; période non précisée dans cette reprise':
    'Government running costs. The report does not specify the period covered.',
  'Dépense publique ; montant annuel en rythme de croisière':
    'Public spending. Annual amount once fully in effect.',
  'Âge légal général ; départs anticipés maintenus':
    'General statutory age, with early retirement options retained',
  'Salaires, pensions et allocations chômage ou handicap':
    'Wages, pensions and unemployment or disability benefits',
  'Âge de départ à la retraite cible': 'Target retirement age',
  'Héritiers de la résidence principale': 'Heirs to the main residence',
  'Retraités et fonctionnaires': 'Pensioners and civil servants',
  'Entreprises réinvestissant en France': 'Businesses reinvesting in France',
  'Part de la consommation finale en 2040':
    'Share of final energy consumption in 2040',
  'Capacités installées en France': 'Installed capacity in France',
  'Aviation dans l’Union européenne': 'Aviation in the European Union',
  'Carburant des vols intérieurs': 'Domestic aviation fuel',
  'Multinationales et profiteurs de guerre':
    'Multinationals and war profiteers',
  'Compagnies pétrolières et gazières': 'Oil and gas companies',
  'TVA proposée sur les énergies': 'Proposed VAT on energy',
  'Logements sociaux': 'Social housing',
  'Logements, catégorie non précisée': 'Homes, with no tenure specified',
  'Logements publics': 'Public housing',
  'Barème de l’impôt sur le revenu': 'Income tax bands',
  'Assurés ayant quarante annuités':
    'Workers with 40 years of pension contributions',
  'Signatures en dix-huit mois': 'Signatures collected within 18 months',
  'Consommateurs d’énergie': 'Energy consumers',
  'Personnes étrangères en situation irrégulière éligibles à l’AME':
    'Undocumented migrants eligible for State Medical Aid (AME)',
  'Travailleurs en emploi et personnes au chômage':
    'Workers in and out of employment',
  'Travailleurs, entreprises et détenteurs des comptes visés':
    'Workers, companies and the affected account holders',
  'Femmes et hommes salariés': 'Women and men in paid employment',
  'Entreprises fournissant des biens aux acheteurs publics':
    'Businesses supplying goods to public buyers',
  'Travailleurs salariés': 'Employees',
  'Salariés des entreprises et secteurs concernés':
    'Employees in the businesses and sectors concerned',
  'Usagers des transports collectifs et, dans le livret de 2026, jeunes de moins de 25 ans':
    'Public transport users and, in the 2026 booklet, people under 25',
  'France en tant qu’État membre de l’Union européenne':
    'France as an EU member state',
};

function choose(dictionary: Record<string, string>, original: string) {
  return Object.hasOwn(dictionary, original)
    ? englishText(dictionary[original])
    : originalText(original);
}

function withState(
  state: ChangeState | null,
  translate: (field: Field) => LocalText,
) {
  if (!state) return null;
  return {
    fields: state.fields.map((field) => ({
      label: Object.hasOwn(labels, field.label)
        ? labels[field.label]
        : field.label,
      ...translate(field),
    })),
    sources: state.sources.map((ref) => {
      const local = sourceTitle(ref.label, 'en');
      return { ...ref, label: local.text, lang: local.lang };
    }),
  };
}

function policyChange(row: Change): Change {
  const version = versionById.get(row.id);
  if (!version) throw new Error('Missing version for journal entry ' + row.id);
  const measure = measureById(version.measureId);
  const before = versionById.get(measure.id + '-v' + (version.number - 1));
  const copy = englishPolicyVersion(measure, version);
  const edition = programmeEdition(version.snapshot.edition, 'en');
  const titleLang = copy.lang === 'en' ? 'en' : 'fr';
  const state = (
    original: ChangeState | null,
    snapshot: typeof version | undefined,
  ) => {
    if (!original || !snapshot) return null;
    return {
      fields: englishPolicyFields(
        measure,
        snapshot,
        original.fields.map(({ label }) => {
          const key = keysByLabel.get(label);
          if (!key) throw new Error('Unknown policy field ' + label);
          return key;
        }),
      ),
      sources: withState(original, ({ text }) => originalText(text))!.sources,
    };
  };
  return {
    ...row,
    author: row.author === null ? null : englishDocumentAuthor(row.author),
    title: copy.title,
    titleLang,
    context: englishScope[version.snapshot.scope] + ' · ' + edition.text,
    contextLang: edition.lang,
    href: before
      ? historyPath(
          { mesure: measure.id, avant: before.number, apres: version.number },
          '/en/history/',
        )
      : (copy.recordHref ?? '/en/history/'),
    before: state(row.before, before),
    after: state(row.after, version),
  };
}

type AgendaState = (typeof agenda.events)[number] & { town?: string };
type EvolutionTrack = (typeof proposalTracks)[number];
type EvolutionState = EvolutionTrack['states'][number];

const changeLabels = new Map([
  ['Mesure ajoutée', 'Proposal added'],
  ['Fiche précisée', 'Details added to the record'],
  ['Fiche corrigée', 'Record corrected'],
  ['Proposition modifiée', 'Proposal revised'],
  ['Rendez-vous ajouté', 'Event added'],
  ['Rendez-vous modifié', 'Event updated'],
  ['Rendez-vous retiré du corpus', 'Event removed from the register'],
  ['Vote documenté', 'Vote recorded'],
  ['Vote corrigé', 'Vote record corrected'],
  ['Vote retiré du corpus', 'Vote removed from the register'],
  ['Comparaison documentée', 'Comparison added'],
]);

export function englishFollowChange(row: Change): Change {
  const label = changeLabels.get(row.label);
  if (!label) throw new Error('Untranslated change label for ' + row.id);
  return { ...translatedChange(row), label };
}

function translatedChange(row: Change): Change {
  if (row.kind === 'mesure') return policyChange(row);
  const evidence = followEvidence.get(row);
  if (!evidence) throw new Error('Missing documentary metadata ' + row.id);
  if (row.kind === 'agenda') {
    const ongoing = evidence.after?.event as AgendaState | undefined;
    const event = (ongoing ?? evidence.before.event) as AgendaState;
    const title = choose(agendaCopy, row.title);
    const when = (event: AgendaState) =>
      agendaDateLabel(event.date, event.latestPossibleDate, 'en');
    const state = (original: ChangeState | null, item?: AgendaState) =>
      withState(original, ({ label, text }) => {
        if (label === 'Rendez-vous' && item)
          return englishText(
            when(item) +
              (item.time
                ? ' at ' + item.time + ' (' + item.timezone + ')'
                : ''),
          );
        if (label === 'Intitulé') return choose(agendaCopy, text);
        return choose(agendaStatuses, text);
      });
    return {
      ...row,
      title: title.text,
      titleLang: title.lang,
      context: [when(event), event.town].filter(Boolean).join(' · '),
      contextLang: 'en',
      href:
        '/en/campaign-agenda/' +
        (ongoing && agendaIds.has(ongoing.id) ? '#' + ongoing.id : ''),
      before: state(row.before, evidence.before?.event),
      after: state(row.after, ongoing),
    };
  }
  if (row.kind === 'vote') {
    const ballot = (evidence.after?.ballot ??
      evidence.before.ballot) as EnglishBallot;
    const title = englishBallot(ballot);
    const state = (original: ChangeState | null, ballot?: EnglishBallot) =>
      withState(original, ({ label, text }) => {
        if (ballot && label === 'Intitulé') {
          const copy = englishBallot(ballot);
          return { text: copy.title, lang: copy.language };
        }
        return choose(voteChoices, text);
      });
    const id = /^\/votes\/([a-z0-9-]+)\/$/.exec(row.href)?.[1];
    return {
      ...row,
      title: title.title,
      titleLang: title.language,
      context:
        englishChambers[ballot.chamber] +
        ' · Vote on ' +
        agendaDateLabel(ballot.date, null, 'en'),
      contextLang: 'en',
      href: id && englishVotes.has(id) ? '/en/votes/' + id + '/' : '/en/votes/',
      before: state(row.before, evidence.before?.ballot),
      after: state(row.after, evidence.after?.ballot),
    };
  }
  const { track, from, to } = evidence as {
    track: EvolutionTrack;
    from: EvolutionState;
    to: EvolutionState;
  };
  const canonical = tracks.get(track.id);
  const published = englishTracks.get(track.id);
  const sameTitle = canonical?.title === track.title && published;
  const sameNote = canonical?.note === track.note && published;
  const state = (_state: ChangeState | null, version: EvolutionState) =>
    withState(_state, ({ label, text }) => {
      if (label === 'Document') {
        const edition = programmeEdition(version.edition, 'en');
        const date = englishDocumentDate(version.date);
        return {
          text: edition.text + ' · ' + date.label + ' ' + date.formatted,
          lang: edition.lang,
        };
      }
      if (label === 'Périmètre') return choose(scopeTexts, text);
      if (label === 'Attribution')
        return englishText('Statement reported in the cited document.');
      const exact = canonical?.states.find(
        ({ id, statement }) =>
          id === version.id && statement === version.statement,
      );
      const local =
        exact && published?.states.find(({ id }) => id === exact.id);
      return local?.language === 'en'
        ? englishText(local.statement)
        : originalText(text);
    });
  return {
    ...row,
    title: sameTitle ? sameTitle.title : track.title,
    titleLang: sameTitle && sameTitle.language === 'en' ? 'en' : 'fr',
    context: sameNote ? sameNote.note : track.note,
    contextLang: sameNote && sameNote.language === 'en' ? 'en' : 'fr',
    href: published?.url ?? '/en/evolution/programme/',
    before: state(row.before, from),
    after: state(row.after, to),
  };
}
