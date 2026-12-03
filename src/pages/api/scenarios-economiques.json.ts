import { sourceCommit } from '../../../scripts/release-revision.mjs';
import retirement from '../../data/retirement-comparison.json';
import { dataset } from '../../lib/data';
import { economicScenarioData } from '../../lib/economic-scenario-data.mjs';

export function GET() {
  return Response.json(economicScenarioData(sourceCommit, retirement, dataset));
}
