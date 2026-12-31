import type { Locator, Page } from '@playwright/test';
import type { Point } from '../engine/agent';
import { stepsOf } from '../engine/develop';
import { expect, pixelPng, type TestFile, ui } from '../fixtures';
import { onPhoto, openGroup } from '../screens/column';
import { panelOf } from './develop';

/*
 * The photo's color (docs/build/items/S-12.md) for its tests in any window:
 * the mixer, black & white, the colors picked, grading, and the two tools
 * that press on the photo.
 */

type Rgb = [number, number, number];
/** Six fields of known colors: on the wheel at 240°, 330°, none, 210°, 24°, 120°. */
export const FIELDS = {
  blue: { color: [50, 50, 200] as Rgb, at: [1 / 6, 0.25] as Point },
  /** Halfway from magenta to red. */
  pink: { color: [200, 40, 120] as Rgb, at: [0.5, 0.25] as Point },
  gray: { color: [128, 128, 128] as Rgb, at: [5 / 6, 0.25] as Point },
  /** Halfway from aqua to blue. */
  sky: { color: [60, 130, 200] as Rgb, at: [1 / 6, 0.75] as Point },
  skin: { color: [224, 172, 140] as Rgb, at: [0.5, 0.75] as Point },
  green: { color: [60, 180, 60] as Rgb, at: [5 / 6, 0.75] as Point },
};
const GRID = [
  ['blue', 'pink', 'gray'],
  ['sky', 'skin', 'green'],
] as const;

/** The six fields as a photo, each `side` pixels wide and high. */
export const fields = (name = 'fields.png', side = 120): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(
    side * 3,
    side * 2,
    (x, y) => FIELDS[GRID[y < side ? 0 : 1][Math.floor(x / side)]].color,
  ),
});

export const mixerOf = (page: Page) => ui(page).column.locator('[data-mixer]');
export const grayOf = (page: Page) => ui(page).column.locator('[data-gray]');
export const pointOf = (page: Page) => ui(page).column.locator('[data-point]');
export const gradingOf = (page: Page) =>
  ui(page).column.locator('[data-grading]');
export const wheelOf = (page: Page) =>
  gradingOf(page).locator('[data-grade-wheel]');
export const reachOf = (page: Page) =>
  page.locator('[data-clipping-marks="reach"]:visible');
export const reachButton = (page: Page) =>
  ui(page).column.getByRole('button', { name: 'Show where it reaches' });

export const grayButton = (page: Page) =>
  panelOf(page).getByRole('button', { name: 'Black & white', exact: true });

/** One of the mixer's colors, shown. */
export async function showBand(page: Page, name: string) {
  const swatch = mixerOf(page).getByRole('button', {
    name: new RegExp(`^${name}(, changed)?$`),
  });
  await swatch.click();
  await expect(swatch).toHaveAttribute('aria-pressed', 'true');
}

/** The tool that drags a color of the photo, from its button. */
export async function takePull(page: Page) {
  await ui(page)
    .column.getByRole('button', { name: 'Drag a color on the photo' })
    .click();
  await expect(pull(page)).toBeVisible();
}
export const pull = (page: Page) => page.locator('[data-color-pull]');
export const pointDropper = (page: Page) =>
  page.locator('[data-dropper][aria-label="Pick a color on the photo"]');

/** Presses on a place of the photo and drags it `up` px. */
export async function dragUp(
  page: Page,
  [x, y]: Point,
  up: number,
  { release = true } = {},
) {
  const at = await onPhoto(page, x, y);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  if (up) await page.mouse.move(at.x, at.y - up, { steps: 5 });
  if (release) await page.mouse.up();
}

/** Picks a new color of the photo at a place, by the dropper. */
export async function pickPoint(page: Page, [x, y]: Point) {
  const group = await openGroup(page, 'Point color');
  await group
    .getByRole('button', { name: /^Pick (a|another) color on the photo$/ })
    .click();
  await expect(pointDropper(page)).toBeVisible();
  const at = await onPhoto(page, x, y);
  await page.mouse.click(at.x, at.y);
}

type Step = {
  stepId: string;
  toolId: string;
  hidden?: boolean;
  note?: string;
  values?: Record<string, unknown>;
};
export const allSteps = async (page: Page) =>
  (await stepsOf(page)) as unknown as Step[];
export const toolsOf = async (page: Page) =>
  (await allSteps(page)).flatMap(({ toolId }) =>
    toolId ? [toolId.slice('layer:'.length)] : [],
  );
export const pointsOf = async (page: Page) =>
  (await allSteps(page)).filter(({ toolId }) => toolId === 'layer:point-color');
export const documentOf = async (page: Page) =>
  JSON.stringify(await stepsOf(page));

/** Where on the wheel a hue and a strength are, on the screen. */
export async function onWheel(page: Page, hue: number, strength: number) {
  await wheelOf(page).scrollIntoViewIfNeeded();
  const box = await wheelOf(page).boundingBox();
  if (!box) throw new Error('no wheel');
  const out = (strength / 100) * 0.41 * box.width;
  const turn = (hue * Math.PI) / 180;
  return {
    x: box.x + box.width / 2 + Math.cos(turn) * out,
    y: box.y + box.height / 2 - Math.sin(turn) * out,
  };
}

/** The middle of a part of the wheel, on the screen. */
export async function middleOf(part: Locator) {
  const box = await part.boundingBox();
  if (!box) throw new Error('not laid out');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The pictures the window asks its render worker for come `ms` late, once
 * `holdFrames` is called: a tool just taken has nothing to read yet. Before
 * the page opens.
 */
export async function lateFrames(page: Page) {
  await page.addInitScript(() => {
    const late = { ms: 0 };
    (window as unknown as { __late: typeof late }).__late = late;
    window.Worker = class extends Worker {
      postMessage(message: unknown, transfer?: unknown) {
        const send = () => super.postMessage(message, transfer as []);
        const { type } = (message ?? {}) as { type?: string };
        if (type === 'frame' && late.ms) setTimeout(send, late.ms);
        else send();
      }
    };
  });
}
export const holdFrames = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    (window as unknown as { __late: { ms: number } }).__late.ms = ms;
  }, ms);

/** The hue (degrees) of a color. */
export function hueOf([r, g, b]: readonly number[]) {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  const sixth =
    max === r
      ? (g - b) / range
      : max === g
        ? (b - r) / range + 2
        : (r - g) / range + 4;
  return (sixth * 60 + 360) % 360;
}
export const between = (a: number, b: number) =>
  Math.abs(((a - b + 540) % 360) - 180);
export const isGray = ([r, g, b]: readonly number[]) => r === g && g === b;
