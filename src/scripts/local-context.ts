import { economyLoader, showEconomy } from './municipal-economy';
import elections from '../data/communes-2022.json';
import { communeCode, communeDataPath, readCommune } from '../lib/communes.mjs';
import {
  localContext,
  territoryDepartment,
  type Department,
} from '../lib/local-context';
async function json(path: string) {
  const r = await fetch(path, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!r.ok) throw Error('Données locales indisponibles');
  return r.json() as Promise<unknown>;
}
export function territoryContext(
  root: HTMLElement,
  aplUrl: string,
  language: 'fr' | 'en' = 'fr',
) {
  const economy = economyLoader(json);
  const areas = JSON.parse(root.dataset.areas!) as Department[];
  let health: Promise<unknown> | undefined;
  return async (code: string, current: () => boolean) => {
    if (!communeCode.test(code)) return;
    health ??= json(aplUrl).catch((e) => {
      health = undefined;
      throw e;
    });
    const department = territoryDepartment(code, areas);
    const [healthResult, ballots, economicResult] = await Promise.allSettled([
      health,
      json(communeDataPath + code.slice(0, 2) + '.json'),
      economy(department, code),
    ]);
    if (!current()) return;
    root.querySelector<HTMLElement>('[data-context-error]')!.hidden =
      healthResult.status === 'fulfilled' &&
      ballots.status === 'fulfilled' &&
      economicResult.status === 'fulfilled';
    showEconomy(
      root,
      economicResult.status === 'fulfilled' ? economicResult.value : null,
      language,
    );
    root.querySelector<HTMLElement>('[data-economy-unavailable]')!.hidden =
      economicResult.status === 'rejected' || economicResult.value !== null;
    const map = healthResult.status === 'fulfilled' ? healthResult.value : null;
    const raw =
      map && typeof map === 'object' && Object.hasOwn(map, code)
        ? (map as Record<string, unknown>)[code]
        : null;
    const apl =
      typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? raw : null;
    let record: ReturnType<typeof readCommune> | null = null;
    if (ballots.status === 'fulfilled' && Array.isArray(ballots.value)) {
      const row = ballots.value.find(
        (r: unknown) => Array.isArray(r) && r[0] === code,
      );
      if (row)
        record = readCommune(
          row,
          code,
          elections.rounds.map((r) => r.candidates.length),
        );
    }
    for (const f of localContext(apl, department, record, language)) {
      const term = root.querySelector('[data-context-field="' + f.key + '"]')!;
      term.querySelector('dt span')!.textContent = f.label;
      term.querySelector('dd')!.textContent = f.value;
      const graphic = term.querySelector<HTMLElement>('[data-ratio]');
      if (graphic) {
        graphic.hidden = f.ratio === null;
        if (f.ratio !== null) {
          graphic
            .querySelector('circle')
            ?.setAttribute('stroke-dasharray', f.ratio + ' 100');
          graphic.querySelector('rect')?.setAttribute('width', String(f.ratio));
        }
      }
      term.toggleAttribute(
        'data-missing',
        f.key === 'population' ? !record?.[3] : f.ratio === null,
      );
    }
    for (const link of root.querySelectorAll<HTMLAnchorElement>(
      '[data-local-topic]',
    ))
      link.href = link.dataset.localTopic + '#commune=' + code;
    const vote = root.querySelector<HTMLAnchorElement>(
      '[data-local-election]',
    )!;
    vote.hidden = !record?.[3];
    vote.href =
      (language === 'en' ? '/en/local-results/' : '/communes/') +
      '#commune=' +
      code;
  };
}
