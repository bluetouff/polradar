import { explorer } from './explorer-data';
import { buildSignalFeed } from './signal-feed.mjs';

export const feed = buildSignalFeed(explorer);
