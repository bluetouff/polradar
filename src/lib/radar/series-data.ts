import { methodologyReviewedThrough, observations } from './data';
import { sourceById } from '../data';
import { explorer } from './explorer-data';
import { understanding } from './understanding';
import {
  buildSeries,
  questionnaireFields,
  publicFacts,
} from './series-index.mjs';

const questions = new Map(
  observations
    .filter((p) => p.round === 'premier')
    .map((p) => [
      p.id,
      questionnaireFields(
        p,
        methodologyReviewedThrough,
        sourceById(p.question.sourceId).url,
      ),
    ]),
);
export const series = buildSeries(explorer, questions, understanding);
export const seriesFacts = publicFacts(series);
