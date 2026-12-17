import { publicationPages, rssResponse } from '../../lib/rss';
export const GET = async () => rssResponse((await publicationPages('en'))[0]);
