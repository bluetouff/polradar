import { createHash } from 'node:crypto';
import { questions, questionThemes } from './questions';
import { positionDivergences } from './divergence-data';
import {
  documentaryRepers,
  retirementQuestion,
} from './documentary-indicators';

const divergences = new Map(positionDivergences.map((row) => [row.id, row]));
export const comparisonReadings = questionThemes
  .map(({ id: theme }) => {
    const subjectRows = questions.filter(
      (question) => question.theme === theme,
    );
    const records = subjectRows.map((question) => {
      const divergence = divergences.get(question.id);
      return [
        question.id,
        {
          versions: question.entries.map(({ version }) => version.id),
          ...(question.id === retirementQuestion
            ? { indicators: documentaryRepers }
            : {}),
          ...(question.id === 'logement-offre-bati'
            ? {
                scopeNotes: Object.fromEntries(
                  question.entries
                    .filter(({ productionTarget }) => productionTarget)
                    .map(({ version, relation }) => [
                      version.id,
                      relation.justification,
                    ]),
                ),
              }
            : {}),
          candidates: question.candidateIds.length,
          coverage: question.coverage,
          alerts: question.alerts,
          complements: question.complements.map(({ version, relation }) => ({
            versionId: version.id,
            justification: relation.justification,
          })),
          reviews: question.reviews.map(
            ({ candidate, sourceId, locator, checked }) => ({
              candidate,
              sourceId,
              locator,
              checked,
            }),
          ),
          related: question.related,
          context: divergence?.context,
          positions: divergence?.positions.map(({ label, entries }) => ({
            label,
            versions: entries.map(({ version }) => version.id),
          })),
        },
      ];
    });
    const body = JSON.stringify(Object.fromEntries(records));
    return {
      theme,
      body,
      digest: createHash('sha256').update(body).digest('hex'),
    };
  })
  .filter((entry) => entry.body !== '{}');
