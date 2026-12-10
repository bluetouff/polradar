import { englishEvidencePublication } from '../../lib/documentary-english';
import { englishExplainerPresentations } from '../../lib/english-articles';
import { englishBriefPresentations } from '../../lib/english-briefs';
import { englishSimulators } from '../../lib/english-simulators.mjs';
export const GET = async () =>
  Response.json({
    ...englishEvidencePublication(),
    briefs: await englishBriefPresentations(),
    explainers: await englishExplainerPresentations(),
    simulators: englishSimulators,
  });
