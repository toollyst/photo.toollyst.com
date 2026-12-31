import type { Page } from '@playwright/test';
import { addLayer, call } from '../engine/agent';
import { settle, ui } from '../fixtures';
import { retouched } from '../retouch/retouch';
import type { XY } from '../selection/area-draw';
import { SIZE, spot } from './pen';

/*
 * A drawing of lines to paint (docs/build/items/S-55.md), on a canvas of
 * 1200 × 800: a frame of four spaces, a line across and one down over it.
 */

export const [RED, BLUE, GREEN, INK] = [
  '#e02020',
  '#2050e0',
  '#20a040',
  '#111111',
];

/** In the space at the top left, the top right, the bottom left and the bottom right. */
export const [TL, TR, BL, BR]: XY[] = [
  [400, 300],
  [800, 300],
  [400, 500],
  [800, 500],
];

const box = ([x0, y0]: XY, [x1, y1]: XY) => ({
  x: x0 / SIZE[0],
  y: y0 / SIZE[1],
  width: (x1 - x0) / SIZE[0],
  height: (y1 - y0) / SIZE[1],
  rotation: 0,
});

/** A straight line from corner to corner of a box that is never flat, by its points in px. */
export async function line(
  page: Page,
  points: readonly XY[],
  values: Record<string, unknown> = {},
) {
  const [x0, y0] = [0, 1].map((k) => Math.min(...points.map((at) => at[k])));
  const [x1, y1] = [0, 1].map(
    (k) => Math.max(...points.map((at) => at[k])) + 1,
  );
  const { stepId } = await addLayer(page, 'layer:path', {
    path: [
      {
        closed: false,
        points: points.map(([x, y]) => ({
          x: (x - x0) / (x1 - x0),
          y: (y - y0) / (y1 - y0),
        })),
      },
    ],
    placement: box([x0, y0], [x1, y1]),
    fill: 'transparent',
    stroke: INK,
    strokeWidth: 1,
    ...values,
  });
  return String(stepId);
}

/** The frame and its two lines, none selected; `values` are the lines'. */
export async function withLines(
  page: Page,
  values: Record<string, unknown> = {},
) {
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: 'transparent',
    stroke: INK,
    strokeWidth: 1,
    placement: box([200, 200], [1000, 600]),
  });
  const across = await line(
    page,
    [
      [150, 400],
      [1050, 400],
    ],
    values,
  );
  const down = await line(
    page,
    [
      [600, 150],
      [600, 650],
    ],
    values,
  );
  await call(page, 'select', { photoId: null, id: 'source', same: null });
  await settle(page);
  return { frame: String(stepId), across, down };
}

/** The spaces, once they are worked out: how many there are. */
export const spaces = (page: Page) => page.locator('[data-bucket]');
export const lit = (page: Page) => page.locator('[data-lit]');
export const way = (page: Page, name: 'space' | 'line' | 'clear') =>
  ui(page).column.locator(`[data-way="${name}"]`);

/** Presses there with the bucket. */
export const pour = async (page: Page, at: XY) =>
  page.mouse.click(...(await spot(page, at)));

/** The live paint there is: its values. */
export const painted = async (page: Page) =>
  (await retouched(page)).find(({ kind }) => kind === 'live-paint');

export const kinds = async (page: Page) =>
  (await retouched(page)).map(({ kind }) => kind);

export const rgb = (hex: string) =>
  [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** The colors in the four spaces, as they show. */
export const FOUR = [TL, TR, BL, BR];
export const share = (places: readonly XY[]) =>
  places.map(([x, y]) => [x / SIZE[0], y / SIZE[1]] as [number, number]);

/** Any color picked for the bucket, by its hex. */
export async function pickColor(page: Page, color: string) {
  await ui(page).column.locator('[data-color]').first().click();
  const hex = page.locator('[data-color-picker]').getByLabel('HEX');
  await hex.fill(color);
  await hex.press('Enter');
  await page.keyboard.press('Escape');
}

/** How many spaces, or lines, have a color. */
export const marks = async (page: Page, of: 'fills' | 'edges') =>
  ((await painted(page))?.values[of] as unknown[] | undefined)?.length ?? 0;

/** The canvas itself. */
export const BARE = rgb('#8899aa');
