import type { APIRoute, GetStaticPaths } from 'astro';
import { historyResources } from '../../../lib/history-packs';

export const getStaticPaths = (() =>
  Array.from(historyResources, ([digest, body]) => ({
    params: { digest },
    props: { body },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(props.body, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
