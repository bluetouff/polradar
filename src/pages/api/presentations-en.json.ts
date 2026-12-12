import { consultationData } from '../../lib/consultation-data';
import { englishEvidencePublication } from '../../lib/documentary-english';
import { englishExplainerPresentations } from '../../lib/english-articles';
import { englishBriefPresentations } from '../../lib/english-briefs';
import { englishCampaignPresentations } from '../../lib/english-campaign';
import { englishEconomicStatementPresentations } from '../../lib/english-economic-statements';
import { englishPolicyDossierPresentations } from '../../lib/english-policy-dossiers';
import { englishSimulators } from '../../lib/english-simulators.mjs';
export const GET = async () =>
  Response.json({
    ...englishEvidencePublication(),
    briefs: await englishBriefPresentations(),
    campaignEvents: englishCampaignPresentations(),
    economicStatements: englishEconomicStatementPresentations(),
    explainers: await englishExplainerPresentations(),
    policyDossiers: englishPolicyDossierPresentations(),
    consultations: consultationData.items.map((item) => ({
      id: item.id,
      title:
        item.author + ' · ' + item.organizationName + ' · ' + item.question.en,
      summary: item.position.en,
      originalUrl: item.url,
      url: item.urlEn,
    })),
    simulators: englishSimulators,
  });
