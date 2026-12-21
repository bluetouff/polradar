import { createHash } from 'node:crypto';
import type { ComparisonRange } from './comparison-data-types';

const digest = (body: string) =>
  createHash('sha256').update(body).digest('hex');
export function jsonPacks() {
  const resources = new Map<string, string>();

  function publish(body: string) {
    const hash = digest(body);
    const length = Buffer.byteLength(body);
    if (length > 10 * 1024 * 1024)
      throw Error('Ressource JSON trop volumineuse');
    resources.set(hash, body);
    return { digest: hash, length };
  }

  function pack() {
    const values: string[] = [];
    let offset = 1; // The opening bracket of the JSON array.
    return {
      add(body: string): ComparisonRange {
        const length = Buffer.byteLength(body);
        const slice: ComparisonRange = [offset, length, digest(body)];
        values.push(body);
        offset += length + 1;
        return slice;
      },
      finish: () => publish('[' + values.join(',') + ']'),
    };
  }

  return { resources, publish, pack };
}
