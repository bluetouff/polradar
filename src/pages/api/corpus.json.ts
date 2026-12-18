import type { APIRoute } from 'astro';
import { pollCoverage } from '../../lib/features.mjs';
import { questionThemes } from '../../lib/questions';
import { dataset } from '../../lib/data';
import {
  publicCredit,
  publicMeasure,
  publicVersion,
} from '../../lib/public-corpus-records';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify({
      ...dataset,
      pollCoverage: pollCoverage(dataset.polls),
      programmeBudgetsUrl: '/api/budgets-programmes.json',
      searchThemes: questionThemes.map(({ id, label }) => ({ id, label })),
      measures: dataset.measures.map(publicMeasure),
      versions: dataset.versions.map(publicVersion),
      engagements: dataset.engagements.map(publicCredit),
    }),
    {
      headers: { 'Content-Type': 'application/json;charset=utf-8' },
    },
  );
