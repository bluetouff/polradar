import { englishRss } from '../../../lib/rss';
export const GET = () =>
  englishRss('Polradar · Campaign briefs', { briefsOnly: true });
