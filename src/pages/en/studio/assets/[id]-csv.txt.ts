import type { APIRoute, GetStaticPaths } from 'astro';
import { studioItems } from '../../../../lib/studio';
import { englishStudioCsv } from '../../../../lib/english-chart-publication';
type Item = (typeof studioItems)[number];
export const getStaticPaths = (() =>
  studioItems.map((item) => ({
    params: { id: item.id },
    props: { item },
  }))) satisfies GetStaticPaths;
export const GET: APIRoute<{ item: Item }> = ({ props }) =>
  new Response(englishStudioCsv(props.item), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
  });
