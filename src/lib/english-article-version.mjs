import { createHash } from 'node:crypto';

export function explainerVersion({ id, body = '', data }) {
  const { title, description, category, published, updated, sources, themes } =
    data;
  return createHash('sha256')
    .update(
      JSON.stringify([
        id,
        title,
        description,
        category,
        published,
        updated,
        sources,
        themes,
        body?.trim() ?? '',
      ]),
    )
    .digest('hex');
}
