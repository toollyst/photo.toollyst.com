import type { Page } from '@playwright/test';
import { addLayer } from '../engine/agent';
import { retouched } from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import { at, SIZE, texts, textThere } from './typing';

/*
 * Where a text's letters go (docs/build/items/S-61.md): on a line, in shapes
 * and boxes, around a layer.
 */

export const LINE_BOX = {
  x: 0.1,
  y: 0.4,
  width: 0.8,
  height: 0.2,
  rotation: 0,
};
/** A straight open line across the canvas, halfway down it. */
export const lineThere = (page: Page, back = false, stroke = '#000000') =>
  addLayer(page, 'layer:path', {
    path: [
      {
        points: [
          { x: back ? 1 : 0, y: 0.5 },
          { x: back ? 0 : 1, y: 0.5 },
        ],
        closed: false,
      },
    ],
    placement: LINE_BOX,
    fill: 'transparent',
    stroke,
    strokeWidth: 0.5,
  });
export const circleThere = (page: Page, placement: object = {}) =>
  addLayer(page, 'layer:shape', {
    shape: 'ellipse',
    fill: '#cfe3ff',
    placement: {
      x: 0.3,
      y: 0.2,
      width: 0.4,
      height: 0.6,
      rotation: 0,
      ...placement,
    },
  });

/** Text that breaks into lines of a tenth of the canvas's short side. */
export const WORDS = 'one two three four five six seven eight nine ten';
export const boxThere = (page: Page, values: object = {}) =>
  textThere(page, {
    text: WORDS,
    fit: 'wrap',
    size: 8,
    placement: { x: 0.05, y: 0.05, width: 0.3, height: 0.5, rotation: 0 },
    ...values,
  });

/** The one text's values. */
export const textValues = async (page: Page) =>
  (await texts(page))[0]?.values as Record<string, unknown>;

export async function dragOn(page: Page, from: XY, to: XY) {
  await page.mouse.move(...(await at(page, from, SIZE)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, to, SIZE)), { steps: 6 });
  await page.mouse.up();
}

/** What the photo's layers are, the lowest first. */
export const kinds = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);
