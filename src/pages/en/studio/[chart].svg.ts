import type { APIRoute, GetStaticPaths } from 'astro';
import {
  englishStudioCharts,
  type EnglishStudioChart,
} from '../../../lib/english-polls';
import { englishGraphic } from '../../../lib/english-studio';

export const getStaticPaths: GetStaticPaths = () =>
  englishStudioCharts.map((chart) => ({
    params: { chart: chart.slug },
    props: { chart },
  }));

export const GET: APIRoute<{ chart: EnglishStudioChart }> = ({
  props: { chart },
}) => {
  return new Response(englishGraphic(chart).svg, {
    headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' },
  });
};
