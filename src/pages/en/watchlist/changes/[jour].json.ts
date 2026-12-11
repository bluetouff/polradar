import type { APIRoute, GetStaticPaths } from 'astro';
import { dataset } from '../../../../lib/data';
import { englishFollowChange } from '../../../../lib/english-follow-journal';
import { followJournal } from '../../../../lib/follow-journal.mjs';
import type { Change } from '../../../../lib/follow-view';
import { sourceCommit } from '../../../../../scripts/release-revision.mjs';

export const getStaticPaths = (() =>
  Array.from(followJournal(dataset).days, ([jour, entries]) => ({
    params: { jour },
    props: { entries },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ entries: Change[] }> = ({ props }) =>
  Response.json({
    sourceCommit,
    entries: props.entries.map(englishFollowChange),
  });
