import { indexCitations } from '../../../lib/radar/citations-data';
export const GET = () => Response.json(indexCitations);
