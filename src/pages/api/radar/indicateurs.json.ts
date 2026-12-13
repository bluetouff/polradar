import { understanding } from '../../../lib/radar/understanding';
import { buildIndicators } from '../../../lib/radar/indicators.mjs';

export const GET = () => Response.json(buildIndicators(understanding));
