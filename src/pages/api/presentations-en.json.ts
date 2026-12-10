import { englishEvidencePublication } from '../../lib/documentary-english';
import { englishBriefPresentations } from '../../lib/english-briefs';
import { englishInheritance } from '../../lib/english-inheritance.mjs';
export const GET = async () =>
  Response.json({
    ...englishEvidencePublication(),
    briefs: await englishBriefPresentations(),
    simulators: [englishInheritance],
  });
