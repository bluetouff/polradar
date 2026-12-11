import type { APIRoute, GetStaticPaths } from 'astro';
import { studioItems } from '../../../../lib/studio';
import {
  englishStudioPublication,
  englishStudioSvg,
} from '../../../../lib/english-chart-publication';
type Item = (typeof studioItems)[number];
export const getStaticPaths = (() =>
  studioItems
    .filter((item) => englishStudioPublication(item).language === 'en')
    .map((item) => ({
      params: { id: item.id },
      props: { item },
    }))) satisfies GetStaticPaths;
export const GET: APIRoute<{ item: Item }> = ({ props }) =>
  new Response(englishStudioSvg(props.item), {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
