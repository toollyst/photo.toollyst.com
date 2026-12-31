import type { Page } from '@playwright/test';

import type { XY } from '../selection/area-draw';

/** Where the picture changed after each move, in ms since it. */
export async function follows(page: Page, places: XY[]) {
  await page.evaluate(() => {
    const seen = { moves: [] as number[], pictures: [] as number[] };
    Object.assign(window, { __seen: seen });
    addEventListener('pointermove', () => seen.moves.push(performance.now()), {
      capture: true,
    });
    const small = new OffscreenCanvas(64, 64).getContext('2d', {
      willReadFrequently: true,
    }) as OffscreenCanvasRenderingContext2D;
    let last = '';
    const look = () => {
      const [stage] = [
        ...document.querySelectorAll<HTMLCanvasElement>('[data-stage] canvas'),
      ].sort((a, b) => b.width * b.height - a.width * a.height);
      small.drawImage(stage, 0, 0, 64, 64);
      const now = small.getImageData(0, 0, 64, 64).data.join();
      if (last && now !== last) seen.pictures.push(performance.now());
      last = now;
      requestAnimationFrame(look);
    };
    look();
  });
  for (const place of places) {
    await page.mouse.move(...place);
    await page.waitForTimeout(150);
  }
  return page.evaluate(() => {
    const { moves, pictures } = (
      window as unknown as {
        __seen: { moves: number[]; pictures: number[] };
      }
    ).__seen;
    return moves.flatMap((move) => {
      const next = pictures.find((time) => time > move);
      return next ? [next - move] : [];
    });
  });
}
