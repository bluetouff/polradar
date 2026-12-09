import { englishProgrammeTracks } from '../../../lib/english-programme-evolution';
import { englishEvidenceCsv } from '../../../lib/english-evidence-csv';
import { sourceCommit } from '../../../../scripts/release-revision.mjs';

export const GET = () =>
  new Response(
    englishEvidenceCsv(
      englishProgrammeTracks.flatMap((track) =>
        track.states.map((state) => ({
          edition: sourceCommit ?? '',
          timeline_id: track.id,
          candidate_id: track.candidate,
          timeline: track.title,
          context: track.note,
          timeline_language: track.language,
          state_id: state.id,
          date: state.date.value,
          date_type: state.date.kind,
          scope: state.scope,
          observed_on: state.observedOn,
          value: state.value ?? '',
          unit: state.unit,
          comparison_basis: state.basisKey,
          statement: state.statement,
          language: state.language,
          version_id: state.versionId ?? '',
          source_id: state.source.id,
          source_url: state.source.url,
          source_locator_fr: state.source.locator,
          source_passage_fr: state.source.quote,
          original_timeline: track.originalUrl,
        })),
      ),
    ),
    { headers: { 'Content-Type': 'text/csv; charset=utf-8' } },
  );
