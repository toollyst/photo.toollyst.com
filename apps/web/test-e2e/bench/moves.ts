import type { Page } from '@playwright/test';

import type { XY } from '../selection/area-draw';

/** How many moves a drag is measured by. */
export const MOVES = 60;

/** The window's own work so far, in ms. */
async function worker(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  return async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const of = (what: string) =>
      metrics.find((each) => each.name === what)?.value ?? 0;
    return (
      1000 *
      (of('ScriptDuration') + of('LayoutDuration') + of('RecalcStyleDuration'))
    );
  };
}

/** Drags from one place of the screen, a move at a time: what each move costs the window. */
export async function moves(page: Page, from: XY, by: (i: number) => XY) {
  const worked = await worker(page);
  await page.mouse.move(...from);
  await page.mouse.down();
  const each: number[] = [];
  for (let i = 1; i <= MOVES; i++) {
    const [dx, dy] = by(i);
    const start = await worked();
    await page.mouse.move(from[0] + dx, from[1] + dy);
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => next(null))),
    );
    each.push((await worked()) - start);
  }
  const sorted = [...each].sort((a, b) => a - b);
  return {
    half: sorted[MOVES / 2],
    most: sorted[Math.ceil(MOVES * 0.95) - 1],
    worst: sorted[MOVES - 1],
  };
}
