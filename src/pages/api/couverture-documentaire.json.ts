import type { APIRoute } from 'astro';
import {
  matrixReferences,
  matrixRows,
  matrixTopics,
} from '../../lib/coverage-data';
import { sourceCommit } from '../../../scripts/release-revision.mjs';

export const GET: APIRoute = () =>
  Response.json({
    version: 1,
    sourceCommit,
    references: matrixReferences,
    unit: 'fiche de mesure',
    topics: matrixTopics,
    records: matrixRows,
  });
