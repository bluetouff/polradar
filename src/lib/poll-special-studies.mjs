import { z } from 'astro/zod';
import { dateSchema, idSchema, publicUrlSchema } from './schema.mjs';
import { commissionIndex, noticeUrl } from './poll-catalogue.mjs';

const label = z.string().trim().min(1).max(350);
const count = z.number().int().positive();
const page = count.max(1000);
const commissionOrigin = new URL(commissionIndex).origin;
const noticePdfUrl = publicUrlSchema
  .refine((value) => {
    const url = new URL(value);
    return (
      url.origin === commissionOrigin &&
      /^\/(?:notices\/)?files\/notices\/\d{4}\/[^/]+\/[^/]+\.pdf$/i.test(
        url.pathname,
      ) &&
      !url.search &&
      !url.hash
    );
  })
  .transform((value) => {
    const url = new URL(value);
    url.pathname = url.pathname.replace(
      /^\/notices(?=\/files\/notices\/)/i,
      '',
    );
    return url.href;
  });
const percentage = z.number().min(0).max(100);
const table = z.strictObject({
  title: label,
  page,
  questionPage: page.optional(),
  resultPage: page.optional(),
  question: label,
  base: label,
  note: label.optional(),
  results: z
    .array(
      z.strictObject({
        label,
        percentage,
        rawPercentage: percentage.optional(),
      }),
    )
    .min(2)
    .max(40)
    .refine((rows) => new Set(rows.map((r) => r.label)).size === rows.length),
});
const reportPdfUrl = publicUrlSchema.refine((value) => {
  const url = new URL(value);
  return /\.pdf$/i.test(url.pathname) && !url.hash && !url.search;
});
const publication = z.strictObject({
  label,
  url: publicUrlSchema,
  date: dateSchema.optional(),
});
const study = z.strictObject({
  category: z.enum(['choix-de-vote', 'opinion']),
  title: label,
  institute: label,
  commissioner: label,
  fieldworkStart: dateSchema,
  fieldworkEnd: dateSchema,
  population: label,
  method: label,
  methodPage: page,
  scope: label,
});
const noticeStudy = study
  .extend({
    downloadId: z.string().regex(/^[1-9][0-9]{0,6}$/),
    number: z.string().regex(/^\d{4,6}[a-z]?$/),
    pdfUrl: noticePdfUrl,
    publication: publication
      .extend({ pdfUrl: reportPdfUrl.optional() })
      .optional(),
    tables: z.array(table).min(1).max(100),
  })
  .refine(
    (s) =>
      s.tables.some((table) => table.resultPage !== undefined) ===
      Boolean(s.publication?.pdfUrl),
    'Rapport de résultats ou pagination manquante',
  );
const reportStudy = study.extend({
  id: idSchema.refine((id) => !id.startsWith('notice-')),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  pdfUrl: reportPdfUrl,
  publication: publication.extend({
    date: dateSchema,
    pdfUrl: z.never().optional(),
  }),
  tables: z
    .array(table.extend({ resultPage: z.never().optional() }))
    .min(1)
    .max(100),
});
const specialStudy = z
  .union([noticeStudy, reportStudy])
  .refine(
    (s) =>
      s.fieldworkStart <= s.fieldworkEnd &&
      (!s.publication?.date || s.publication.date >= s.fieldworkEnd) &&
      new Set(s.tables.map((t) => t.title)).size === s.tables.length,
    'Dates ou tables de l’enquête incohérentes',
  );

/** @param {unknown} raw @param {ReturnType<import('./poll-catalogue.mjs').catalogueCoverage>} notices */
export function documentedSpecialStudies(raw, notices) {
  const published = new Map(
    notices
      .filter((r) => r.status === 'hors_series')
      .map((r) => [r.downloadId, r]),
  );
  const rows = specialStudy.array().max(300).parse(raw);
  const noticeRows = rows.filter((row) => 'downloadId' in row);
  if (
    published.size !== noticeRows.length ||
    new Set(noticeRows.map((row) => row.downloadId)).size !== noticeRows.length
  )
    throw Error('Enquêtes hors séries incohérentes avec le catalogue');
  const reports = rows.filter((row) => 'id' in row);
  if (new Set(reports.map((row) => row.id)).size !== reports.length)
    throw Error('Identifiants de rapports d’institut en double');
  return rows.map((row) => {
    if ('id' in row) return { ...row, url: row.pdfUrl };
    const notice = published.get(row.downloadId);
    const evidence = new Set(notice?.audit?.evidencePages);
    if (
      !notice ||
      !notice.audit ||
      notice.number !== row.number ||
      !evidence.has(row.methodPage) ||
      row.tables.some(
        (table) =>
          !evidence.has(table.page) ||
          (table.questionPage !== undefined &&
            !evidence.has(table.questionPage)),
      )
    )
      throw Error('Table sans page relue dans la notice ' + row.number);
    return {
      ...row,
      id: 'notice-' + row.downloadId,
      url: noticeUrl(row.downloadId),
      sha256: notice.audit.sha256,
    };
  });
}
