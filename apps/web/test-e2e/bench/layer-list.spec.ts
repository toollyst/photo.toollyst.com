import type { Page } from '@playwright/test';

import { callTool, expect, settle, test } from '../fixtures';

/*
 * The layers' list with thousands of them (docs/build/items/S-70.md): how
 * long a press on a row takes to be drawn, and the frames while the list
 * scrolls and a row is dragged through it. Not a test: run by hand, alone
 * on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/layer-list --project=bench
 */

test.beforeEach(() => test.setTimeout(600_000));

/** A canvas with `10 ** power` shapes, ten to a group, ten groups to another and so on; the groups open. */
async function design(page: Page, power: number) {
  await page.goto('/');
  const made = await callTool(
    page,
    'run',
    {
      code: `await photo.newCanvas({ width: 200, height: 200, background: '#ffffff' });
        const top = async () => (await photo.getPhoto({})).layers.map((row) => row.groupId ?? row.stepId);
        for (let i = 0; i < 10; i++) await photo.addLayer({ toolId: 'layer:shape', values: null, layerId: null });
        for (let i = 1; i < ${power}; i++) {
          await photo.groupIntoLayer({ stepIds: await top(), name: 'Ten' });
          for (let j = 1; j < 10; j++) await photo.layer({ id: (await top()).at(-1), action: 'duplicate', with: null, name: null });
        }`,
      timeoutSeconds: 120,
    },
    'auto',
  );
  expect((made as { isError?: boolean }).isError).toBeFalsy();
  await page.getByRole('button', { name: 'Only the list' }).click();
  await settle(page).catch(() => undefined);
}

/** The longest and the middling time between frames while something is done. */
async function frames(page: Page, act: () => Promise<void>) {
  await page.evaluate(() => {
    const times: number[] = [];
    let last = performance.now();
    const step = (now: number) => {
      times.push(now - last);
      last = now;
      if ((window as unknown as { on: boolean }).on)
        requestAnimationFrame(step);
    };
    Object.assign(window, { on: true, times });
    requestAnimationFrame(step);
  });
  await act();
  const times = await page.evaluate(() => {
    const { times } = window as unknown as { times: number[] };
    Object.assign(window, { on: false });
    return times.slice(2);
  });
  const sorted = times.sort((a, b) => a - b);
  const at = (share: number) =>
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
  return `median ${at(0.5).toFixed(0)}, p95 ${at(0.95).toFixed(0)}, most ${sorted.at(-1)?.toFixed(0)} ms (${times.length} frames)`;
}

for (const power of [1, 3, 4]) {
  test(`${10 ** power} layers`, async ({ page }) => {
    await design(page, power);
    const list = page.locator('[data-layer-list]');
    const scroller = list.locator('..');
    // From the press until the row is drawn picked.
    const presses = await page.evaluate(async () => {
      const times: number[] = [];
      for (let i = 0; i < 12; i++) {
        const rows = [
          ...document.querySelectorAll<HTMLElement>(
            '[data-row]:not([aria-current])',
          ),
        ];
        const row = rows[(i * 5) % Math.min(12, rows.length)];
        const start = performance.now();
        row.querySelector<HTMLElement>('button')?.click();
        await new Promise((done) =>
          requestAnimationFrame(() => requestAnimationFrame(done)),
        );
        times.push(performance.now() - start);
        await new Promise((done) => setTimeout(done, 400));
      }
      return times.sort((a, b) => a - b);
    });
    console.log(
      `S-70 ${10 ** power}: press to drawn, median ${presses[6].toFixed(0)}, most ${presses.at(-1)?.toFixed(0)} ms`,
    );
    const box = await scroller.boundingBox();
    if (!box) throw new Error('no list');
    await page.mouse.move(box.x + 100, box.y + 200);
    console.log(
      `S-70 ${10 ** power}: scrolling`,
      await frames(page, async () => {
        for (let i = 0; i < 40; i++) await page.mouse.wheel(0, 900);
      }),
    );
    console.log(
      `S-70 ${10 ** power}: dragging`,
      await frames(page, async () => {
        await page.mouse.down();
        for (let i = 0; i < 80; i++) {
          await page.mouse.move(
            box.x + 100,
            box.y + 200 + 180 * Math.sin(i / 8),
          );
        }
        await page.mouse.move(box.x + 100, box.y + box.height - 6);
        await page.waitForTimeout(1500);
        await page.keyboard.press('Escape');
        await page.mouse.up();
      }),
    );
  });
}
