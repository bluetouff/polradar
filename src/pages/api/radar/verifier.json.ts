import { explorer } from '../../../lib/radar/explorer-data';
import { analysisIndex } from '../../../lib/radar/analyses';
import { lecturesPubliees } from '../../../lib/radar/affirmations-lectures.mjs';

export const GET = () =>
  Response.json(lecturesPubliees(explorer, analysisIndex));
