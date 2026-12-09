import { watch } from './data';
import history from '../data/daily-updates.json';
import {
  dailyHistorySchema,
  sourceFreshness,
  sourceReviewStarts,
} from './daily-updates.mjs';
const checks = [
  ...watch,
  ...dailyHistorySchema.parse(history).flatMap((run) => run.sourceChecks ?? []),
];
export const technicalFreshness = sourceFreshness(checks);
export const reviewStarts = sourceReviewStarts(checks);
