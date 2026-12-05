import { radarEntries } from '../../../lib/radar/publication';
export const GET = () => Response.json(radarEntries);
