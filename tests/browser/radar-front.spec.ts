import { test, expect } from '@playwright/test';
import { singleChange } from '../../src/lib/radar/switch.mjs';
import { combined } from '../../src/lib/radar/exploration.mjs';

type Score = {
  id: string;
  value: number | null;
  below: number | null;
  rank: number | null;
  topTwo?: boolean | null;
};
type Row = {
  id: string;
  survey: string;
  round: string;
  start: string;
  end: string;
  institute: string;
  source: string;
  sample: number | null;
  results: Score[];
};
for (const en of [false, true]) {
  const path = en ? '/en/radar/' : '/radar/';
  const percent = (n: number) =>
    n.toLocaleString(en ? 'en-GB' : 'fr-FR') + (en ? '%' : ' %');
  const label = (s?: Score) =>
    !s
      ? en
        ? 'Not listed'
        : 'Hors liste'
      : s.value != null
        ? percent(s.value)
        : s.below != null
          ? (en ? '<' : '< ') + percent(s.below)
          : en
            ? 'Not reported'
            : 'Non publié';
  test(
    path +
      ' • la comparaison attribue les scores à la bonne liste et donne les deux pages sources',
    async ({ page, request }) => {
      const doc = await (
        await request.get('/api/radar/comprendre.json')
      ).json();
      const pair = singleChange(doc);
      await page.goto(path);
      const opening = page.locator('.rf-opening');
      if (!pair) {
        await expect(opening).toHaveCount(0);
        return;
      }
      const names = new Map<string, string>(
        doc.candidats.map((c: { id: string; nom: string }) => [c.id, c.nom]),
      );
      const [a, b] = pair.sides;
      expect(
        a.proof.liste.filter((id: string) => !b.proof.liste.includes(id)),
      ).toEqual([pair.pivot]);
      expect(
        b.proof.liste.every((id: string) => a.proof.liste.includes(id)),
      ).toBe(true);
      for (const [index, side] of pair.sides.entries()) {
        const list = opening.locator('.rf-side').nth(index);
        await expect(list).toHaveAttribute('data-list', side.proof.id);
        await expect(list.locator('h3')).toContainText(
          (en ? ['With', 'Without'] : ['Avec', 'Sans'])[index] +
            ' ' +
            names.get(pair.pivot),
        );
        await expect(list.locator('.rf-person b')).toHaveText(
          side.top.slice(1).map((s: Score) => names.get(s.id)),
        );
        await expect(list.locator('.rf-place strong')).toHaveText(
          side.top.slice(1).map((s: { score: number }) => percent(s.score)),
        );
        await expect(
          opening.locator('.rf-source a').nth(index),
        ).toHaveAttribute('href', side.proof.source);
        await expect(list.locator('.rf-gap b')).toContainText(
          side.gap.toLocaleString(en ? 'en-GB' : 'fr-FR') + ' point',
        );
      }
      const portraits = opening.locator('.rf-place .portrait');
      await expect(portraits).toHaveCount(4);
      await portraits.locator('img').evaluateAll(async (images) => {
        await Promise.all(
          images.map((img) => (img as HTMLImageElement).decode()),
        );
      });
      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });
        await expect(opening.locator('.rf-lines')).toBeVisible({
          visible: width === 1440,
        });
        for (const [w, h] of await portraits.evaluateAll((faces) =>
          faces.map((face) => [face.clientWidth, face.clientHeight]),
        )) {
          expect(w).toBeGreaterThan(0);
          expect(w).toBeLessThanOrEqual(106);
          expect(h).toBe(w);
        }
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBe(width);
      }
      await opening.locator('summary').press('Enter');
      const scores = opening.locator('tbody tr');
      await expect(scores).toHaveCount(a.proof.liste.length);
      for (const id of a.proof.liste) {
        const tr = scores.filter({
          has: page.getByRole('rowheader', {
            name: names.get(id),
            exact: true,
          }),
        });
        await expect(tr.locator('td')).toHaveText(
          pair.sides.map((s) => {
            const score = s.proof.resultats.find((r: Score) => r.id === id);
            return label(
              score && {
                id,
                value: score.score,
                below: score.sous,
                rank: score.rang,
              },
            );
          }),
        );
      }
      await opening.locator('summary').press('Enter');
      await expect(opening.locator('table')).toBeHidden();
    },
  );

  test(
    path +
      ' • le tour, les listes, les rangs et les absences restent dans leur propre enquête',
    async ({ page, request }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const {
        rows,
        people,
      }: { rows: Row[]; people: { id: string; name: string }[] } = await (
        await request.get('/api/radar/explorer.json')
      ).json();
      const byId = new Map(rows.map((r) => [r.id, r]));
      const names = new Map(people.map((c) => [c.id, c.name]));
      await page.goto(path);
      const poll = page.locator('.rf-poll');
      if (!(await poll.count())) return;
      await page.locator('.rf-jumps a[href="#sondage"]').press('Enter');
      await expect(poll).toBeInViewport();
      const list = poll.locator('#rf-lists > div:visible');
      const first = byId.get((await list.getAttribute('data-scenario'))!)!;
      await expect(list.locator('li strong')).toHaveText(
        first.results.filter((s) => s.rank != null && s.rank <= 4).map(label),
      );
      await expect(list.locator('a').last()).toHaveAttribute(
        'href',
        first.source,
      );
      const duels = rows.filter(
        (r) =>
          r.survey === first.survey &&
          r.round === 'second' &&
          r.start === first.start &&
          r.end === first.end &&
          r.institute === first.institute &&
          r.results.length === 2,
      );
      await expect(poll.locator('.rf-duel')).toHaveCount(duels.length);
      if (duels.length) {
        await poll.getByRole('radio').first().press('ArrowRight');
        await expect(list).toBeHidden();
        for (const row of duels) {
          const duel = poll.locator('.rf-duel[data-scenario="' + row.id + '"]');
          await expect(duel).toBeVisible();
          await expect(duel.locator('a')).toHaveAttribute('href', row.source);
          if (row.sample)
            await expect(duel.locator('p')).toContainText(
              row.sample.toLocaleString(en ? 'en-GB' : 'fr-FR'),
            );
          for (const score of row.results) {
            const side = duel
              .locator('dl div')
              .filter({ hasText: names.get(score.id) });
            await expect(side.locator('dd')).toHaveText(label(score));
          }
        }
        await poll.getByRole('radio').last().press('ArrowLeft');
        await expect(list).toBeVisible();
      }
      const select = page.locator('.rf-select select');
      if (!(await select.count())) return;
      await page.locator('.rf-jumps a[href="#candidat-radar"]').press('Enter');
      await expect(select).toBeInViewport();
      await expect(select).toBeEnabled();
      const ids = await page
        .locator('#rf-result tbody tr')
        .evaluateAll((nodes) =>
          nodes.map((el) => el.getAttribute('data-scenario')!),
        );
      const survey = byId.get(ids[0])!.survey;
      const scenarios = rows.filter(
        (r) => r.survey === survey && r.round === 'premier',
      );
      expect(ids.sort()).toEqual(scenarios.map((s) => s.id).sort());
      const candidates = [
        ...new Set(scenarios.flatMap((row) => row.results.map((r) => r.id))),
      ].filter((id) => id !== combined);
      await expect(select.locator('option')).toHaveCount(candidates.length);
      for (const id of candidates) {
        await select.selectOption(id);
        const table = await page
          .locator('#rf-result tbody tr')
          .evaluateAll((nodes) =>
            nodes.map((el) => ({
              id: el.getAttribute('data-scenario')!,
              href: el.querySelector('a')!.getAttribute('href'),
              score: el.querySelector('td:last-child')!.textContent!.trim(),
              rank: el.querySelector('td')!.textContent!.trim(),
              top: el.classList.contains('rf-top'),
            })),
          );
        for (const cell of table) {
          const row = byId.get(cell.id)!;
          const score = row.results.find((s) => s.id === id);
          expect(cell.href).toBe(row.source);
          expect(cell.score).toBe(label(score));
          expect(cell.top).toBe(score?.topTwo === true);
          if (score?.rank != null)
            expect(parseInt(cell.rank, 10)).toBe(score.rank);
          if (!score) expect(cell.rank).toBe('');
        }
      }
      await page.setViewportSize({ width: 320, height: 780 });
      expect(
        await page.evaluate(async () => {
          document.documentElement.style.setProperty(
            'font-size',
            '200%',
            'important',
          );
          await document.fonts.ready;
          return document.documentElement.scrollWidth;
        }),
      ).toBe(320);
    },
  );
}
