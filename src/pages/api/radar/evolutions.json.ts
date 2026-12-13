import { memory } from '../../../lib/radar/memory-data';
import { seriesFacts } from '../../../lib/radar/series-data';
import { dureeFacts } from '../../../lib/radar/duree-data';
import { evolutionIndex } from '../../../lib/radar/evolutions.mjs';
export const GET = () =>
  Response.json(evolutionIndex(memory, [...seriesFacts, ...dureeFacts]));
