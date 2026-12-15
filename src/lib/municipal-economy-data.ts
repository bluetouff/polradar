import { readFileSync } from 'node:fs';
import type { EconomyArea } from './municipal-economy';

// Build only. The browser requests one department at a time.
export const economyAreas: Record<string, EconomyArea> = JSON.parse(
  readFileSync('src/data/territoires/economie.json', 'utf8'),
);

const communes = Object.values(economyAreas).flatMap((area) =>
  Object.values(area.communes),
);
const count = (field: keyof (typeof communes)[number]) =>
  communes.filter((row) => typeof row[field] === 'number').length;
export const economyCoverage = {
  median: count('median'),
  poverty: count('poverty'),
  unemployment: count('unemployment'),
  price: count('price'),
  debt: count('debt'),
};
