import { explorer } from './explorer-data';
import { methodologyReviewedThrough, observations } from './data';
import { leadScope } from './polls.mjs';
import { feed } from './signals';
import { buildDuree } from './duree-index.mjs';

const methods = new Map(
  observations.map((poll) => [
    poll.id,
    leadScope(poll, methodologyReviewedThrough),
  ]),
);
export const { facts: dureeFacts, doc: dureeData } = buildDuree(
  explorer,
  feed,
  methods,
);
