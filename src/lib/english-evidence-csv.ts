import { csvValue } from './features.mjs';
import type {
  englishRetirement,
  englishEvolution,
} from './documentary-english';
import { sourceCommit } from '../../scripts/release-revision.mjs';

export function pensionRows(entries: typeof englishRetirement) {
  return entries.flatMap(
    ({
      id,
      versionId,
      author,
      numerator,
      denominator,
      method,
      dates,
      conditions,
    }) =>
      conditions.flatMap(
        ({ id: criterion, label, state, stateLabel, text, sources }) =>
          sources.map((proof) => ({
            edition: sourceCommit ?? '',
            indicator_id: id,
            measure_version: versionId,
            author,
            documented_criteria: numerator,
            applicable_criteria: denominator ?? '',
            method: method.id,
            method_version: method.version,
            reviewed_on: dates.reviewedOn,
            criterion_id: criterion,
            criterion: label,
            state,
            state_label: stateLabel,
            explanation: text,
            source_id: proof.id,
            source_url: proof.url,
            source_passage_fr: proof.passage,
            source_version: proof.version,
          })),
      ),
  );
}

export function evolutionRows(edition: typeof englishEvolution) {
  return edition.events.map(
    ({
      id,
      kind,
      kindLabel,
      inWindow,
      author,
      facet,
      note,
      before,
      after,
    }) => ({
      edition: sourceCommit ?? '',
      indicator_id: edition.id,
      method: edition.method.id,
      method_version: edition.method.version,
      window_start_inclusive: edition.window.start,
      window_end_exclusive: edition.window.end,
      transition_id: id,
      classification: kind,
      classification_label: kindLabel,
      window_status: inWindow,
      author,
      facet,
      explanation: note,
      before_id: before.id,
      before_date: before.date.value,
      before_date_type: before.date.kind,
      before_text: before.text,
      before_source: before.source.url,
      before_passage_fr: before.source.passage,
      after_id: after.id,
      after_date: after.date.value,
      after_date_type: after.date.kind,
      after_text: after.text,
      after_source: after.source.url,
      after_passage_fr: after.source.passage,
    }),
  );
}

export function englishEvidenceCsv(rows: Record<string, string | number>[]) {
  return (
    '\uFEFF' +
    [Object.keys(rows[0]), ...rows.map(Object.values)]
      .map((row) => row.map(csvValue).join(','))
      .join('\r\n') +
    '\r\n'
  );
}
