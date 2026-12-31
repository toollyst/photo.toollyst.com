import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { settle } from '../fixtures';
import { retouched } from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import { SIZE, spot } from './pen';

/*
 * Shapes to build with (docs/build/items/S-52.md): red and blue, which
 * overlap, and green apart, on a canvas of 1200 × 800.
 */

export const [RED, BLUE, GREEN, BARE] = [
  '#ff0000',
  '#0000ff',
  '#00aa00',
  '#8899aa',
];

const rect = (x: number, y: number, width: number, height: number) => ({
  x: x / SIZE[0],
  y: y / SIZE[1],
  width: width / SIZE[0],
  height: height / SIZE[1],
  rotation: 0,
});

/** Red 200–600 wide, blue 400–800 over it, green 900–1100; all 200–600 high. */
export async function withShapes(page: Page) {
  const ids: string[] = [];
  for (const [fill, x, width] of [
    [RED, 200, 400],
    [BLUE, 400, 400],
    [GREEN, 900, 200],
  ] as const) {
    const { stepId } = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      placement: rect(x, 200, width, 400),
    });
    ids.push(String(stepId));
  }
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);
  const [red, blue, green] = ids;
  return { red, blue, green };
}

/** In red alone, where both are, in blue alone, and in green. */
export const IN_RED: XY = [300, 400];
export const IN_BOTH: XY = [500, 400];
export const IN_BLUE: XY = [700, 400];
export const IN_GREEN: XY = [1000, 400];

/** The shapes there are, bottom first: what each is, its color, and where it is across, px. */
export const shapesNow = async (page: Page) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'shape' || kind === 'path')
    .map(({ id, kind, values }) => {
      const { x, width } = values.placement as { x: number; width: number };
      return {
        id,
        kind,
        fill: values.fill,
        from: Math.round(x * SIZE[0]),
        to: Math.round((x + width) * SIZE[0]),
      };
    });

/** Goes by these pixels of the photo with the button held. */
export async function go(page: Page, places: readonly XY[], up = true) {
  const [first, ...rest] = await Promise.all(
    places.map((at) => spot(page, at)),
  );
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const at of rest) await page.mouse.move(...at, { steps: 5 });
  if (up) await page.mouse.up();
}

/** The parts under the hand, once those there are are known. */
export const lit = (page: Page) => page.locator('[data-lit]');
export const parts = (page: Page) => page.locator('[data-parts]');
