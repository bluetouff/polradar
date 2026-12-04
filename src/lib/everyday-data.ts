import { dataset } from './data';
import { everydayCoverage } from './everyday-coverage.mjs';

export const everydayCoverageById = everydayCoverage(dataset);
export type EverydayCoverage = NonNullable<
  ReturnType<typeof everydayCoverageById.get>
>;
