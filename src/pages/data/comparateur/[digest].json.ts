import type { APIRoute, GetStaticPaths } from 'astro';
import { comparisonResources } from '../../../lib/comparison-packs';

export const getStaticPaths = (() =>
  Array.from(comparisonResources, ([digest, body]) => ({
    params: { digest },
    props: { body },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(props.body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
