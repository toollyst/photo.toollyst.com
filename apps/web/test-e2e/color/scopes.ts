import type { Page } from '@playwright/test';
import { expect, openWithPicker, pixelPng, settle, ui } from '../fixtures';
import { onScreen, type XY } from '../selection/area-draw';

/*
 * The scopes over the photo's values and the samples pinned on it
 * (docs/build/items/N-03.md), for the tests of a mouse and of a finger: a
 * photo of color bars, whose places on each scope a standard says.
 */

export const SIZE: XY = [840, 600];

/** Color bars at 75%, and white first: as wide as each other, over a gray half. */
export const BARS: readonly (readonly [number, number, number])[] = [
  [191, 191, 191],
  [191, 191, 0],
  [0, 191, 191],
  [0, 191, 0],
  [191, 0, 191],
  [191, 0, 0],
  [0, 0, 191],
];
export const GRAY = 128;
/** The middle of a bar. */
export const onBar = (bar: number): XY => [120 * bar + 60, 150];

export async function openBars(page: Page, path = '/') {
  await page.goto(path);
  await openWithPicker(page, [
    {
      name: 'bars.png',
      mimeType: 'image/png',
      buffer: pixelPng(SIZE[0], SIZE[1], (x, y) => {
        const bar = BARS[Math.floor(x / 120)] ?? BARS[0];
        return y < 300 ? [...bar] : [GRAY, GRAY, GRAY];
      }),
    },
  ]);
  await settle(page);
}

export const boxOf = (page: Page) =>
  ui(page).column.locator('[data-photo-histogram]');

export type Lit = { x: number; y: number; color: number[] };

/** The places of the scope that are lit, 0–1 of it, each with its color; brighter than half when `bright`. */
export const litOn = (page: Page): Promise<Lit[]> =>
  boxOf(page)
    .locator('[data-scope-picture]')
    .evaluate((canvas) => {
      const { width, height } = canvas as HTMLCanvasElement;
      const context = (canvas as HTMLCanvasElement).getContext('2d');
      const data = context?.getImageData(0, 0, width, height).data ?? [];
      const lit: Lit[] = [];
      for (let i = 0; i < width * height; i++)
        if (data[i * 4 + 3])
          lit.push({
            x: ((i % width) + 0.5) / width,
            y: (Math.floor(i / width) + 0.5) / height,
            color: [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]],
          });
      return lit;
      type Lit = { x: number; y: number; color: number[] };
    });

/** Where a color lies on a vectorscope that shows `reach` from its middle to its edge (Rec. 709). */
export function onRound([r, g, b]: readonly number[], reach = 0.54) {
  const light = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const cb = (b - light) / 1.8556 / 255;
  const cr = (r - light) / 1.5748 / 255;
  return { x: 0.5 + cb / (2 * reach), y: 0.5 - cr / (2 * reach) };
}

/** Every color there has a place lit within two cells, and nothing is lit elsewhere. */
export function expectLit(
  lit: readonly Lit[],
  places: readonly { x: number; y: number }[],
) {
  const near = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(a.x - b.x, a.y - b.y) < 2.5 / 256;
  for (const place of places)
    expect(
      lit.some((each) => near(each, place)),
      `nothing at ${JSON.stringify(place)}`,
    ).toBe(true);
  expect(
    lit.filter((each) => !places.some((place) => near(each, place))),
  ).toEqual([]);
}

export async function pickScope(
  page: Page,
  view: 'histogram' | 'vectorscope' | 'waveform' | 'parade',
) {
  await boxOf(page).locator('[data-scope-menu]').click();
  await page.locator(`[data-scope-view="${view}"]`).click();
  await expect(boxOf(page)).toHaveAttribute('data-scope-shown', view);
}

export const hover = async (page: Page, at: XY) =>
  page.mouse.move(...(await onScreen(page, SIZE, at)));

/** The samples' tool in hand, by its name in the finder. */
export async function takeSampler(page: Page, name: string) {
  await page.keyboard.press('ControlOrMeta+k');
  const field = page.getByRole('dialog').getByRole('combobox');
  await field.fill(name);
  await expect(page.getByRole('option').first()).toContainText(name);
  await field.press('Enter');
  await expect(field).toHaveCount(0);
}
