import { buildUnderstanding } from './understand.mjs';
import { explorer } from './explorer-data';
import { methodologyReviewedThrough, observations } from './data';
import { leadScope } from './polls.mjs';
import { sourceById } from '../data';

const methods = new Map(
  observations.map((poll) => {
    const q = poll.question;
    const m = leadScope(poll, methodologyReviewedThrough);
    return [
      poll.id,
      {
        perimetre: m.leadScope,
        critere: m.leadBasis,
        population: poll.population,
        recueil: poll.method,
        scenario: poll.scenario,
        question: q.wording,
        base: q.base,
        revue: q.checked,
        questionnaire:
          sourceById(q.sourceId).url.split('#')[0] + '#page=' + q.page,
      },
    ];
  }),
);
export const understanding = buildUnderstanding(explorer, methods);
