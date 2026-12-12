import { englishRadarLink } from './english-explorer';
import { explorer } from './explorer-data';
import { buildSignalFeed } from './signal-feed.mjs';

export const feed = buildSignalFeed(explorer);
export const englishFeed = buildSignalFeed(explorer, englishRadarLink);
