import { englishEvidencePublication } from '../../lib/documentary-english';
import { englishBriefPresentations } from '../../lib/english-briefs';
export const GET = async () =>
  Response.json({
    ...englishEvidencePublication(),
    briefs: await englishBriefPresentations(),
  });
