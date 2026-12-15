import illustrations from '../data/article-illustrations.json' with { type: 'json' };
import { isBriefId } from './brief-illustrations.mjs';

export function artworkPath(art) {
  if (typeof art !== 'string' || !/^(?:dossiers|breves)\/[a-z0-9-]+$/.test(art))
    throw Error('Chemin d’illustration invalide');
  return '/illustrations/' + art + '.png';
}

export function articleIllustration(id) {
  if (!isBriefId(id) || !Object.hasOwn(illustrations, id)) return;
  return artworkPath(illustrations[id]);
}
