import input from '../data/consultations.json';
import { sourceCommit } from '../../scripts/release-revision.mjs';
import { dataset } from './data';
import { consultationEdition } from './consultations.mjs';

export const consultationData = consultationEdition(
  input,
  dataset,
  sourceCommit,
);
export const consultationOrganizations = input.organizations;
export const consultationGroups = Map.groupBy(
  consultationData.items,
  (item) => item.topic,
);
