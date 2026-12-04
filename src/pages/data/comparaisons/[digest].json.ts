import type { APIRoute, GetStaticPaths } from 'astro';
import { comparisonReadings } from '../../../lib/comparison-readings';

export const getStaticPaths = (() =>
  comparisonReadings.map(({ digest, body }) => ({
    params: { digest },
    props: { body },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute = ({ props }) =>
  new Response(props.body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
