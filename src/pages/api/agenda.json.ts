import { agenda } from '../../lib/visual-data';
import { candidates, electionRounds, events, sources } from '../../lib/data';

const electionMediaRules = events.filter(
  (event) =>
    event.kind === 'announced' &&
    event.category === 'calendrier' &&
    event.dateKind === 'evenement' &&
    event.sources.includes('arcom-presidentielle-2027-regles'),
);
export function GET() {
  return new Response(
    JSON.stringify({
      ...agenda,
      electionRounds,
      electionMediaRules,
      candidates: candidates.filter(
        (c) =>
          agenda.events.some((e) => e.candidate === c.id) ||
          agenda.sourceChecks.some((s) => s.candidate === c.id),
      ),
      sources: sources.filter(
        (s) =>
          agenda.events.some(
            (e) => e.source === s.id || e.additionalSources?.includes(s.id),
          ) ||
          agenda.sourceChecks.some((entry) => entry.source === s.id) ||
          electionRounds.some((round) => round.sources.includes(s.id)) ||
          electionMediaRules.some((rule) => rule.sources.includes(s.id)) ||
          (electionMediaRules.length > 0 &&
            s.id === 'arcom-recommandation-audiovisuel-2027'),
      ),
    }),
    { headers: { 'Content-Type': 'application/json; charset=utf-8' } },
  );
}
