import type { APIRoute, GetStaticPaths } from 'astro';
import { englishQuestionComparison } from '../../../../lib/english-compare';
import {
  englishQuestions,
  type EnglishQuestion,
} from '../../../../lib/english-questions';

export const getStaticPaths = (() =>
  englishQuestions.map((question) => ({
    params: { id: question.original.id },
    props: { question },
  }))) satisfies GetStaticPaths;

export const GET: APIRoute<{ question: EnglishQuestion }> = ({ props }) =>
  Response.json(englishQuestionComparison(props.question));
