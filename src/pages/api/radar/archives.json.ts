import { archiveRegister, radarHistory } from '../../../lib/radar/history.mjs';
export const GET = () => Response.json(archiveRegister(radarHistory.entries));
