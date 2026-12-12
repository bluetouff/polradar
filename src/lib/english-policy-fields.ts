import { englishDocumentAuthor } from './english-document-author.mjs';
import { sourceTitle } from './english-source-titles';
import { readingNote } from './english-reference';
import { snapshotLabels } from './follow-measures.mjs';
import {
  englishDate,
  englishPolicyDetail,
  englishPolicyVersion,
  englishScope,
  englishSource,
} from './english';
import { programmeEdition } from './english-programme-editions';
import {
  measureById,
  versions,
  type Measure,
  type MeasureVersion,
} from './data';

type Key = keyof typeof snapshotLabels;
export type LocalText = { text: string; lang: 'en' | 'fr' };
export const englishText = (text: string): LocalText => ({ text, lang: 'en' });
export const originalText = (text: string): LocalText => ({ text, lang: 'fr' });
export const englishPolicyFieldLabels: Record<Key, string> = {
  title: 'Title',
  description: 'Proposal',
  beneficiaries: 'Who it applies to',
  timing: 'Timing',
  financing: 'Funding',
  metrics: 'Figures',
  amounts: 'Amounts',
  sourceRefs: 'References',
  scope: 'Type of document',
  partyAuthor: 'Collective author',
  edition: 'Edition',
  checked: 'Date accessed',
};

const older: Record<string, string> = {
  'Épargne des ménages. Modalités de collecte et montant non précisés.':
    'Household savings. The proposal does not specify how the money would be collected or how much would be raised.',
  'Assurés concernés par le projet de réforme des retraites.':
    'People covered by the proposed pension reform.',
  'Enseignants.': 'Teachers.',
  'Référendum envisagé en décembre 2028.':
    'The proposal envisages a referendum in December 2028.',
  'EPR supplémentaires proposés': 'Proposed additional EPR reactors',
};
const period = {
  mois: 'per month',
  an: 'per year',
  mandat: 'per term',
  ponctuel: 'one-off',
};
const number = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 20 });

export function englishPolicyFields(
  measure: Measure,
  version: MeasureVersion,
  keys: Key[],
) {
  const { snapshot } = version;
  const copy = englishPolicyVersion(measure, version);
  const detail = englishPolicyDetail(measure);
  function value(key: Key): LocalText {
    const raw = snapshot[key];
    if (raw === null || raw === undefined || raw.length === 0)
      return englishText('Unspecified');
    switch (key) {
      case 'title':
      case 'description':
        return {
          text: key === 'title' ? copy.title : copy.summary,
          lang: copy.lang === 'en' ? 'en' : 'fr',
        };
      case 'beneficiaries':
      case 'timing':
      case 'financing': {
        const original = snapshot[key]!;
        const local =
          (original === measure[key] ? detail?.[key] : undefined) ??
          (Object.hasOwn(older, original) ? older[original] : undefined);
        return local ? englishText(local) : originalText(original);
      }
      case 'edition':
        return snapshot.edition === measure.edition && detail
          ? englishText(detail.edition)
          : programmeEdition(snapshot.edition, 'en');
      case 'scope':
        return englishText(englishScope[snapshot.scope]);
      case 'checked':
        return englishText(englishDate(snapshot.checked));
      case 'sourceRefs': {
        const refs = snapshot.sourceRefs.map((ref) => {
          const source = englishSource(ref.sourceId, ref);
          return [sourceTitle(source.title, 'en'), readingNote(ref.locator)];
        });
        if (refs.flat().some((row) => row.lang === 'fr'))
          return originalText(
            snapshot.sourceRefs
              .map((ref) =>
                [englishSource(ref.sourceId).title, ref.locator].join(' · '),
              )
              .join('\n'),
          );
        return englishText(
          refs.map((row) => row.map(({ text }) => text).join(' · ')).join('\n'),
        );
      }
      case 'metrics':
      case 'amounts': {
        let translated = true;
        const local =
          key === 'metrics'
            ? snapshot.metrics.map((row) => {
                const reference = measure.metrics.find(
                  ({ key }) => row.key === key,
                );
                const field = detail?.metrics?.[row.key];
                const label =
                  field && reference?.label === row.label
                    ? field.label
                    : older[row.label];
                const unit =
                  field && reference?.unit === row.unit ? field.unit : row.unit;
                const condition =
                  row.condition &&
                  field &&
                  reference?.condition === row.condition
                    ? field.condition
                    : row.condition;
                translated &&=
                  Boolean(label) &&
                  (!row.condition ||
                    Boolean(field && reference?.condition === row.condition));
                return [
                  label ?? row.label,
                  number.format(row.value) + ' ' + unit,
                  condition,
                ]
                  .filter(Boolean)
                  .join(' · ');
              })
            : snapshot.amounts.map((row) => {
                const index = measure.amounts.findIndex(
                  (current) => JSON.stringify(current) === JSON.stringify(row),
                );
                const field = detail?.amounts?.[index];
                translated &&= Boolean(field);
                return [
                  field?.label ?? row.label,
                  number.format(row.value) + ' ' + (field?.unit ?? row.unit),
                  period[row.period],
                  row.basis === 'brut'
                    ? 'gross'
                    : row.basis === 'net'
                      ? 'net'
                      : '',
                  field?.condition ?? row.condition,
                ]
                  .filter(Boolean)
                  .join(' · ');
              });
        return { text: local.join('\n'), lang: translated ? 'en' : 'fr' };
      }
      case 'partyAuthor': {
        const name = englishDocumentAuthor(String(raw));
        return name === raw ? originalText(name) : englishText(name);
      }
    }
  }
  return keys.map((key) => ({
    label: englishPolicyFieldLabels[key],
    ...value(key),
  }));
}

export function englishHistoryFields() {
  const keys = [
    'beneficiaries',
    'timing',
    'financing',
    'metrics',
    'amounts',
    'scope',
    'partyAuthor',
    'edition',
    'sourceRefs',
  ] as const;
  const repeated = new Set(
    versions
      .filter(({ number }) => number > 1)
      .map(({ measureId }) => measureId),
  );
  return Object.fromEntries(
    versions
      .filter(({ measureId }) => repeated.has(measureId))
      .map((version) => {
        const measure = measureById(version.measureId);
        const populated = keys.filter(
          (key) =>
            version.snapshot[key] !== null && version.snapshot[key]?.length,
        );
        return [
          version.id,
          Object.fromEntries(
            englishPolicyFields(measure, version, populated).map(
              ({ text, lang }, index) => [populated[index], { text, lang }],
            ),
          ),
        ];
      }),
  );
}
