import type { APIRoute, GetStaticPaths } from 'astro';
import { polls, sources } from '../../../lib/data';
import {
  pollGraphic,
  pollEmbeds,
  legacyPollGraphics,
} from '../../../lib/poll-graphic.mjs';
import { creditStudioGraphic } from '../../../lib/studio-rights';

export const getStaticPaths = (() => {
  const current = pollEmbeds(polls);
  return [...current, ...legacyPollGraphics(polls, current)].map(
    ({ id, latest }) => ({
      params: { serie: id },
      props: { latest },
    }),
  );
}) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(
    creditStudioGraphic(pollGraphic(props.latest, sources, true), 'sondages')
      .svg,
    {
      headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
    },
  );
