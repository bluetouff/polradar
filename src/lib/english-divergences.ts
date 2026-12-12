import { createHash } from 'node:crypto';
import translations from '../data/english-divergences.json';
import { measureById, type MeasureVersion } from './data';
import { englishPolicyRecord, englishPolicyVersion } from './english';

const labels: Record<string, string> = translations.labels;
const historical: Record<
  string,
  { from: string; title: string; summary: string }
> = translations.history;

export function englishDivergenceCopy(text: string) {
  return Object.hasOwn(labels, text) ? labels[text] : text;
}

export function englishDivergenceRecord(version: MeasureVersion) {
  const current = englishPolicyRecord(version.id);
  if (current) return current;
  const previous = englishPolicyVersion(
    measureById(version.measureId),
    version,
  );
  if (
    previous.lang === 'en' &&
    previous.recordHref &&
    !previous.machineTranslated
  )
    return { ...previous, href: previous.recordHref };
  if (!Object.hasOwn(historical, version.id)) return undefined;
  const { title, description } = version.snapshot;
  const fingerprint = createHash('sha256')
    .update(JSON.stringify([version.id, title, description]))
    .digest('hex');
  const copy = historical[version.id];
  if (copy.from !== fingerprint) return undefined;
  return { title: copy.title, summary: copy.summary, href: undefined };
}
