import { comparisonSurveys, evidenceFor, featuredPair } from './radar/data';
import {
  pairNoiseThreshold,
  scenarioDisplayTitle,
} from './radar/presentation.mjs';
import { personId } from './radar/exploration.mjs';
import { reading } from './radar/graphics.mjs';
import { englishPollChoice, englishPollScenario } from './english-poll-labels';
import { pollValue } from './english-polls';
import { documentedPolls, formatDate } from './data';
import { englishDate } from './english';

const polls = new Map(documentedPolls.map((p) => [p.id, p]));
const surveys = comparisonSurveys.filter((s) => s.firstRoundPairs.length);
const all = surveys.flatMap((s) => s.firstRoundPairs);

// Use the Radar's reviewed differences, including nulls. The axis stays fixed
// when switching surveys. Each half covers the largest gap in the edition.
export const gapLimit = Math.max(
  2,
  2 *
    Math.ceil(
      Math.max(
        0,
        ...all.flatMap((p) => p.results.map((r) => Math.abs(r.delta ?? 0))),
      ) / 2,
    ),
);
export function pollMatchData(en: boolean) {
  const t = (fr: string, eng: string) => (en ? eng : fr);
  const date = en ? englishDate : formatDate;
  const number = new Intl.NumberFormat(t('fr-FR', 'en-GB'), {
    maximumFractionDigits: 1,
  });
  const value = (n: number | null, status: string, below: number | null) =>
    en
      ? pollValue({ value: n, tested: status !== 'non-teste', below })
      : reading(n, status, below);
  function list(id: string) {
    const p = polls.get(id)!;
    const { result, usefulSample } = evidenceFor(id);
    const title = (en ? englishPollScenario(p) : p.scenario).replace(
      /^(Premier tour|First round) · /,
      '',
    );
    const label = scenarioDisplayTitle(p.scenario, p.results.length);
    const count = p.results.length;
    return {
      id,
      count,
      title:
        label !== p.scenario
          ? t('Liste de ' + count + ' noms', 'List of ' + count + ' candidates')
          : title,
      expanded: label !== p.scenario,
      ranked: p.results
        .slice()
        .sort(
          (x, y) =>
            (y.percentage ?? -1) - (x.percentage ?? -1) ||
            x.name.localeCompare(y.name, 'fr'),
        )
        .map((r) => personId(r.id)),
      source: result.url,
      page: result.page,
      base:
        usefulSample === null
          ? t('Effectif non précisé', 'Sample not reported')
          : number.format(usefulSample) + t(' exprimés', ' expressed choices'),
    };
  }
  const groups = surveys.map((s) => {
    const ids = [...new Set(s.firstRoundPairs.flatMap((p) => [p.aId, p.bId]))];
    const options = ids.map(list);
    const matches = s.firstRoundPairs.map((p) => {
      const a = ids.indexOf(p.aId),
        b = ids.indexOf(p.bId);
      const threshold = pairNoiseThreshold(
        evidenceFor(p.aId).usefulSample,
        evidenceFor(p.bId).usefulSample,
      );
      const rows = p.results
        .map((r) => ({
          id: personId(r.id),
          name: en ? englishPollChoice(r.name) : r.name,
          a: r.aStatus === 'non-teste' ? null : value(r.a, r.aStatus, r.aBelow),
          b: r.bStatus === 'non-teste' ? null : value(r.b, r.bStatus, r.bBelow),
          delta: r.delta,
        }))
        .sort(
          (x, y) =>
            (y.delta === null ? -1 : Math.abs(y.delta)) -
              (x.delta === null ? -1 : Math.abs(x.delta)) ||
            x.name.localeCompare(y.name, t('fr', 'en')),
        );
      return {
        id: p.id,
        a,
        b,
        rows,
        threshold,
        cue:
          threshold === null
            ? t(
                'Effectif utile manquant pour au moins une liste.',
                'At least one sample size is unavailable.',
              )
            : t(
                'Les écarts jusqu’à environ ' +
                  number.format(threshold) +
                  ' points sont grisés. Ce repère indicatif ne permet pas de conclure à une différence significative.',
                'Gaps up to about ' +
                  number.format(threshold) +
                  ' points are muted. This guide is not a significance test.',
              ),
        radar: t('/radar/enquetes/', '/en/radar/surveys/') + s.id + '/#' + p.id,
      };
    });
    return {
      id: s.id,
      title: s.institute + ' · ' + date(s.end),
      options,
      matches,
    };
  });
  return { groups, start: featuredPair?.id, limit: gapLimit };
}
export type MatchData = ReturnType<typeof pollMatchData>;
