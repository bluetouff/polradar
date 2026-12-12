import { feed } from '../../../lib/radar/signals';
export const GET = () => Response.json(feed);
