import {
  economyPath,
  economyReading,
  type Economy,
} from '../lib/municipal-economy';
import type { Department } from '../lib/local-context';

function readRow(row: unknown): Economy {
  if (!row || typeof row !== 'object' || Array.isArray(row))
    throw Error('Indicateurs invalides');
  const item = row as Economy;
  for (const [key, value] of Object.entries(item)) {
    if ((key === 'median' || key === 'poverty') && value === 'C') continue;
    if (key === 'sales' && value === 'boundary') continue;
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      Math.abs(value) > 1e9
    )
      throw Error('Valeur invalide');
    if (
      (key === 'poverty' || key === 'unemployment') &&
      (value < 0 || value > 100)
    )
      throw Error('Taux invalide');
    if (
      (key === 'median' || key === 'sales' || key === 'price') &&
      (value < 0 || !Number.isSafeInteger(value))
    )
      throw Error('Montant invalide');
  }
  if (
    item.price !== undefined &&
    (typeof item.sales !== 'number' || item.sales < 5)
  )
    throw Error('Série DVF insuffisante');
  return item;
}

export function economyLoader(json: (url: string) => Promise<unknown>) {
  let cached: { area: string; data: Promise<unknown> } | undefined;
  return async (department: Department | undefined, code: string) => {
    if (!department) return null;
    const area = department.code;
    const url = economyPath(area);
    if (cached?.area !== area) cached = { area, data: json(url) };
    const request = cached;
    try {
      const data = await request.data;
      if (
        !data ||
        typeof data !== 'object' ||
        !('department' in data) ||
        data.department !== area ||
        !('communes' in data) ||
        !('reference' in data) ||
        !data.communes ||
        typeof data.communes !== 'object'
      )
        throw Error('Département invalide');
      if (!Object.hasOwn(data.communes, code)) return null;
      const local = readRow((data.communes as Record<string, unknown>)[code]);
      return {
        local,
        reference: readRow(data.reference),
        name: department.name,
        url,
      };
    } catch (error) {
      if (cached === request) cached = undefined;
      throw error;
    }
  };
}

type AreaReading = Awaited<ReturnType<ReturnType<typeof economyLoader>>>;
export function showEconomy(
  root: HTMLElement,
  data: AreaReading,
  language: 'fr' | 'en',
) {
  const section = root.querySelector<HTMLElement>('[data-economy]')!;
  section.hidden = !data;
  if (!data) return;
  const reading = economyReading(data.local, data.reference, language);
  for (const item of reading.comparisons) {
    const metric = section.querySelector(
      '[data-economic-field="' + item.key + '"]',
    )!;
    metric.querySelector('[data-level=department] dt')!.textContent =
      (language === 'en' ? 'Department' : 'Département') + ' · ' + data.name;
    for (const [key, value, width] of [
      ['commune', item.value, item.localWidth],
      ['department', item.reference, item.refWidth],
    ] as const) {
      const line = metric.querySelector('[data-level="' + key + '"]')!;
      line.querySelector('dd')!.textContent = value;
      const track = line.querySelector<HTMLElement>('.track')!;
      track.hidden = width === null;
      track.querySelector('rect')!.setAttribute('width', String(width ?? 0));
    }
  }
  section.querySelector('[data-sales]')!.textContent = reading.saleNote;
  for (const item of reading.accounts)
    section.querySelector('[data-account="' + item.key + '"]')!.textContent =
      item.value;
  section.querySelector<HTMLElement>('[data-negative]')!.hidden =
    !reading.accounts.some((item) => item.negative);
  section.querySelector<HTMLAnchorElement>('[data-economy-source]')!.href =
    data.url;
}
