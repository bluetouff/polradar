import { memory } from './memory-data';
import { examples, variation } from './variations.mjs';
export const selections = examples(memory);
export const readings = selections.map((s) => variation(memory, s));
