import type { APIRoute, GetStaticPaths } from 'astro';
import comparison from '../../../data/retirement-comparison.json';
import { dataset } from '../../../lib/data';
import {
  retirementCard,
  retirementSources,
} from '../../../lib/retirement-embed.mjs';
import { creditStudioGraphic } from '../../../lib/studio-rights';
export const getStaticPaths = (() =>
  comparison.cohorts.map((cohort) => ({
    params: { cohorte: cohort.id },
    props: { cohort },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute = ({ props }) => {
  const card = retirementCard(comparison, props.cohort, dataset);
  const graphic = creditStudioGraphic(
    {
      ...card,
      width: 480,
      title: 'Retraites · génération ' + props.cohort.label,
      alt: card.summary,
      dateLabel: card.date,
      sources: retirementSources(comparison.legalSources, card.programmes),
    },
    'retraites',
  );
  return new Response(graphic.svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
};
