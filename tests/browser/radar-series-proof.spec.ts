import { expect, test } from '@playwright/test';

type Series = {
  id: string;
  legacyIds: string[];
  referenceObservationId: string;
  observations: { observationId: string }[];
};
type Evidence = {
  id: string;
  result: { url: string };
  notice: { url: string };
};

test('Chaque série conserve sa notice, son lien et son accès sans JavaScript', async ({
  browser,
  page,
  request,
  baseURL,
}) => {
  const data: { series: Series[]; evidence: Evidence[] } = await (
    await request.get('/api/radar/v1.json')
  ).json();
  const byId = new Map(data.evidence.map((r) => [r.id, r]));
  const series = new Map(data.series.map((s) => [s.id, s]));
  const sources = (row: Series) => {
    const ids = row.observations.length
      ? row.observations.map((o) => o.observationId)
      : [row.referenceObservationId];
    return ids.flatMap((id) => [
      byId.get(id)!.result.url,
      byId.get(id)!.notice.url,
    ]);
  };
  const fallback = await browser.newPage({
    baseURL,
    javaScriptEnabled: false,
    viewport: { width: 320, height: 780 },
  });
  try {
    await fallback.goto('/radar/#series');
    const entries = await fallback
      .locator('#series .radar-panel')
      .evaluateAll((panels) =>
        panels.map((panel) => {
          let proof = panel.querySelector('.radar-evidence');
          if (!proof) {
            proof = panel.nextElementSibling;
            while (proof?.classList.contains('radar-panel'))
              proof = proof.nextElementSibling;
          }
          return {
            id: panel.id,
            aliases: Array.from(
              panel.querySelectorAll('.radar-anchor'),
              (a) => a.id,
            ),
            permalink:
              panel.querySelector<HTMLAnchorElement>('.radar-citation a')?.hash,
            links: Array.from(
              proof?.querySelectorAll<HTMLAnchorElement>(
                '.radar-source-line a',
              ) ?? [],
              (a) => a.href,
            ),
          };
        }),
      );
    expect(entries).toHaveLength(series.size);
    const targets = await fallback
      .locator('#series-catalogue a')
      .evaluateAll((links) =>
        links.map((a) => (a as HTMLAnchorElement).hash.slice(1)).sort(),
      );
    expect(targets).toEqual([...series.keys()].sort());
    for (const entry of entries) {
      const row = series.get(entry.id)!;
      expect(entry.aliases).toEqual(row.legacyIds);
      expect(entry.permalink).toBe('#' + row.id);
      expect(entry.links).toEqual(expect.arrayContaining(sources(row)));
    }
    if (!entries.length) return;
    await page.goto('/radar/#series');
    await expect(page.locator('#series-selection')).toBeEnabled();
    for (const i of new Set([
      0,
      Math.floor(entries.length / 2),
      entries.length - 1,
    ])) {
      const row = series.get(entries[i].id)!;
      await fallback.goto('/radar/#' + (row.legacyIds[0] ?? row.id));
      await expect(fallback.locator('#' + row.id)).toBeVisible();
      const proof = fallback.locator('#series .radar-evidence:visible');
      await expect(proof).toHaveCount(1);
      await expect(proof.locator('a').first()).toBeAttached();
      await page.goto('/radar/#' + row.id);
      await expect(page.locator('#series-selection')).toHaveValue(row.id);
      const enhanced = page.locator('#' + row.id + ' .radar-evidence');
      await expect(enhanced).toBeVisible();
      for (const element of [proof, enhanced]) {
        const links = await element
          .locator('a')
          .evaluateAll((links) =>
            links.map((a) => (a as HTMLAnchorElement).href),
          );
        expect(links).toEqual(expect.arrayContaining(sources(row)));
      }
    }
  } finally {
    await fallback.close();
  }
});
