import type { Locator, Page } from '@playwright/test';

import { expect, ui } from '../fixtures';

/*
 * A handle on the photo dragged: what each move costs the window, whether
 * the handle stays under the pointer, and when the picture follows.
 */

export const idle = (page: Page, timeout = 60_000) =>
  expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout });

const STEPS = 90;

/**
 * Drags `point` 90 moves, `to(share)` of the way (CSS pixels from where it
 * was taken, by the share of the drag done and the photo's size on the
 * screen), and tells of it. `clings`: whether the handle goes where the
 * pointer does, not along a way of its own.
 */
export async function followed(
  page: Page,
  name: string,
  point: Locator,
  to: (
    share: number,
    photo: { width: number; height: number },
  ) => [x: number, y: number],
  { clings = true, wait = 60_000 }: { clings?: boolean; wait?: number } = {},
) {
  const box = await point.boundingBox();
  const photo = await ui(page).stage.boundingBox();
  if (!box || !photo) throw new Error('not laid out');

  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  /** The window's own work so far, in ms. */
  const worked = async () => {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const of = (what: string) =>
      metrics.find((each) => each.name === what)?.value ?? 0;
    return (
      (of('ScriptDuration') +
        of('LayoutDuration') +
        of('RecalcStyleDuration')) *
      1000
    );
  };
  // When the picture changes: a small copy of it, looked at each frame.
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { __seen: seen });
    const reading = new OffscreenCanvas(16, 16).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    let last = '';
    const look = () => {
      const stage = [
        ...document.querySelectorAll<HTMLCanvasElement>('[data-stage] canvas'),
      ].sort((a, b) => b.width * b.height - a.width * a.height)[0];
      reading.drawImage(stage, 0, 0, 16, 16);
      const now = reading.getImageData(0, 0, 16, 16).data.join();
      if (now !== last) seen.push(performance.now());
      last = now;
    };
    Object.assign(window, { __look: look });
  });
  const look = () =>
    page.evaluate(() => (window as unknown as { __look: () => void }).__look());

  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  const each: number[] = [];
  const off: number[] = [];
  for (let i = 1; i <= STEPS; i++) {
    const [dx, dy] = to(i / STEPS, photo);
    const start = await worked();
    await page.mouse.move(x + dx, y + dy);
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => next(null))),
    );
    each.push((await worked()) - start);
    const at = await point.boundingBox();
    if (!at) throw new Error('gone');
    off.push(
      Math.hypot(at.x + at.width / 2 - x - dx, at.y + at.height / 2 - y - dy),
    );
    await look();
  }
  const stopped = await page.evaluate(() => performance.now());
  await page.mouse.up();
  // On to the end: the small copy of the last values, then all of its pixels.
  const looking = await page.evaluateHandle(() =>
    window.setInterval(
      (window as unknown as { __look: () => void }).__look,
      50,
    ),
  );
  await idle(page, wait);
  const done = await page.evaluate(() => performance.now());
  await looking.evaluate((id) => window.clearInterval(id));
  await look();
  const seen = await page.evaluate(
    () => (window as unknown as { __seen: number[] }).__seen,
  );
  const sorted = [...each].sort((a, b) => a - b);
  const at95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
  // The first look is at what was there.
  const during = seen.filter((time) => time <= stopped).slice(1);
  const after = seen.filter((time) => time > stopped);
  console.log(
    `drag ${name}: a move's work, median ${sorted[STEPS / 2].toFixed(1)}, 95% ${at95.toFixed(1)}, most ${sorted[STEPS - 1].toFixed(1)} ms; ${clings ? `off the pointer at most ${Math.max(...off).toFixed(1)} px; ` : ''}new pictures as it is dragged ${during.length}, at ${during.map((time) => Math.round(time - seen[0])).join(' ')} ms; let go of, at ${after.map((time) => Math.round(time - stopped)).join(' ')} ms, all of it by ${Math.round(done - stopped)} ms`,
  );
  expect.soft(at95, name).toBeLessThanOrEqual(16);
  if (clings) expect.soft(Math.max(...off), name).toBeLessThanOrEqual(1.5);
}
