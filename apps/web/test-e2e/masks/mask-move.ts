import { expect, type Page } from '@playwright/test';
import { addLayer, colorsAt, start } from '../engine/agent';
import { blank, type XY } from '../selection/area-draw';
import { rested } from './mask';

/*
 * A mask moved by itself, what it masks staying (docs/build/items/S-96.md):
 * white over black, so what shows of it is its mask.
 */

export const SIZE: XY = [600, 400];
const [W, H] = SIZE;

/** A box, strokes over it, and a part taken away: 100–300 across, 80–240 down. */
const MASK = {
  mask: 'area',
  maskFeather: 0,
  maskSelection: {
    parts: [
      {
        op: 'add',
        shape: {
          kind: 'rect',
          rect: { x: 100 / W, y: 80 / H, width: 200 / W, height: 160 / H },
        },
      },
      {
        op: 'subtract',
        shape: {
          kind: 'ellipse',
          rect: { x: 220 / W, y: 160 / H, width: 80 / W, height: 80 / H },
        },
      },
      {
        op: 'subtract',
        shape: {
          kind: 'paint',
          strokes: [
            {
              erase: false,
              size: 10,
              points: [120 / W, 120 / H, 200 / W, 120 / H],
            },
          ],
        },
      },
    ],
    feather: 0,
    invert: false,
  },
};

export async function maskedWhite(page: Page, path = '/') {
  await start(page, path);
  await blank(page, W, H, '#000000');
  const { stepId } = (await addLayer(page, 'layer:fill', {
    color: '#ffffff',
    ...MASK,
  })) as { stepId: string };
  await rested(page);
  return stepId;
}

/** How much shows at places all over the photo, 10 px apart, `by` pixels from there. */
export async function shows(page: Page, [dx, dy]: XY = [0, 0]) {
  const at: [number, number][] = [];
  for (let y = 45; y < 300; y += 10) {
    for (let x = 65; x < 400; x += 10) {
      at.push([(x + dx + 0.5) / W, (y + dy + 0.5) / H]);
    }
  }
  return (await colorsAt(page, at)).map(([red]) => red);
}

/** Places that show otherwise than they did: an edge between two pixels aside. */
export const others = (a: readonly number[], b: readonly number[]) =>
  a.filter((value, i) => Math.abs(value - b[i]) > 40).length;

export const maskBox = (page: Page) =>
  page.locator('[data-mask-box="here"]:not([inert] *)');

export const pressed = (page: Page, on: string) =>
  page.locator(`[${on}]:not([inert] *)`);

/** What shows has come to be that, `by` pixels on. */
export const comesTo = (page: Page, was: readonly number[], by: XY) =>
  expect
    .poll(async () => others(await shows(page, by), was), { timeout: 15_000 })
    .toBeLessThanOrEqual(6);
