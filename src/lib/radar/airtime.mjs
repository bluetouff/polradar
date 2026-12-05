import { z } from 'astro/zod';
import { dateSchema, idSchema, publicUrlSchema } from '../schema.mjs';
import { airtimeIncrement, airtimeShare } from './changes.mjs';
import { shiftDay } from './time.mjs';

const duration = z.number().int().min(0).max(15_811_200).nullable();
const file = z
  .strictObject({
    id: idSchema,
    publication: dateSchema,
    checked: dateSchema,
    start: dateSchema,
    end: dateSchema,
    phase: z.enum(['premiere-periode', 'seconde-periode', 'campagne']),
    kind: z.enum(['parole', 'antenne']),
    mode: z.enum(['periode', 'cumul']),
    media: z.string().min(1).max(100),
    geography: z.string().min(1).max(100),
    universe: z.string().min(1).max(220),
    source: publicUrlSchema.refine(
      (value) => new URL(value).hostname === 'www.arcom.fr',
    ),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    totalSeconds: duration,
    rows: z
      .array(
        z.strictObject({
          id: idSchema,
          label: z.string().min(1).max(120),
          seconds: duration,
        }),
      )
      .min(1)
      .max(150),
  })
  .refine((value) => {
    const { start, end, publication, checked, phase, kind, rows } = value;
    return (
      start <= end &&
      end <= publication &&
      publication <= checked &&
      (phase === 'premiere-periode'
        ? start >= '2027-01-04' && end <= '2027-03-15' && kind === 'parole'
        : start >= '2027-03-16') &&
      new Set(rows.map(({ id }) => id)).size === rows.length
    );
  }, 'Relevé électoral hors de son périmètre');
export const electoralAirtimeSchema = z.strictObject({
  version: z.literal(1),
  releves: z
    .array(file)
    .max(2000)
    .refine((rows) => new Set(rows.map(({ id }) => id)).size === rows.length),
});

/** @param {unknown} input */
export function electoralAirtime(input, asOf) {
  const parsed = electoralAirtimeSchema.parse(input);
  const known = parsed.releves.filter(
    (row) => row.checked <= asOf && row.publication <= asOf,
  );
  const keyOf = (row) =>
    JSON.stringify([
      row.phase,
      row.kind,
      row.media,
      row.geography,
      row.universe,
    ]);
  return known
    .sort((a, b) => a.end.localeCompare(b.end) || a.id.localeCompare(b.id))
    .map((row, i) => {
      const scope = keyOf(row);
      const previous = known
        .slice(0, i)
        .findLast(
          (a) =>
            a.end < row.end &&
            a.mode === 'cumul' &&
            a.start === row.start &&
            keyOf(a) === scope,
        );
      const denominator = row.rows.map(({ seconds }) => seconds);
      return {
        ...row,
        interval:
          row.mode === 'periode'
            ? { start: row.start, end: row.end }
            : previous
              ? { start: shiftDay(previous.end, 1), end: row.end }
              : null,
        referenceId: row.mode === 'cumul' ? (previous?.id ?? null) : null,
        rows: row.rows.map((item, index) => {
          const baseline = previous?.rows.find(({ id }) => id === item.id);
          const delta =
            row.mode === 'periode'
              ? null
              : airtimeIncrement(
                  previous && baseline
                    ? {
                        ...previous,
                        scope,
                        category: previous.kind,
                        seconds: baseline.seconds,
                      }
                    : null,
                  { ...row, scope, category: row.kind, seconds: item.seconds },
                );
          return {
            ...item,
            share: airtimeShare(denominator, row.totalSeconds, index),
            delta,
          };
        }),
      };
    });
}
