import type { APIRoute, GetStaticPaths } from 'astro';
import {
  englishPollEmbeds,
  englishPollGraphic,
} from '../../../../../lib/english-poll-embeds';
export const getStaticPaths = (() =>
  englishPollEmbeds.flatMap(({ id, latest, waves }) => [
    { params: { kind: 'series', id }, props: { observation: latest.id } },
    ...waves.map(({ id }) => ({
      params: { kind: 'waves', id },
      props: { observation: id },
    })),
  ])) satisfies GetStaticPaths;
export const GET: APIRoute<{ observation: string }> = ({ props }) =>
  new Response(englishPollGraphic(props.observation).svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
