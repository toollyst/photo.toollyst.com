import type { Page } from '@playwright/test';
import { exported, keepModels, modelsKept, start } from '../engine/agent';
import { openFromDisk } from '../engine/files/on-disk';
import { reopened } from '../engine/models/kept';
import { keptFinders, standInFoundModels } from '../files/found-models';
import {
  callTool,
  expect,
  notBusy,
  settle,
  type TestFile,
  ui,
} from '../fixtures';
import { thingsPhoto } from '../things';
import type { XY } from './area-draw';
import { onScreen, title } from './area-draw';
import { THINGS_SIZE } from './find';

/*
 * What a hand does with a selection (docs/build/items/S-23.md): the group's
 * buttons, and what of the finished picture they changed, pixel by pixel.
 */

export type WorkId =
  | 'fill'
  | 'erase'
  | 'adjust'
  | 'mask'
  | 'layer'
  | 'move'
  | 'background'
  | 'crop'
  | 'stroke'
  | 'path';

/** The group: whole, or the row while a tool that selects is in hand. */
export const work = (page: Page) => ui(page).column.locator('[data-area-work]');

/** The line that says what it works on. */
export const aimLine = (page: Page) => work(page).locator('[data-aim-line]');

/** One of them, in the group or behind More. */
export const workButton = (page: Page, id: WorkId) =>
  work(page).locator(`[data-work="${id}"]`);

const BEHIND: readonly WorkId[] = [
  'layer',
  'move',
  'background',
  'crop',
  'stroke',
  'path',
];

/** Presses one, wherever it stands. */
export async function doWork(page: Page, id: WorkId) {
  const row = (await work(page).getAttribute('data-area-work')) === 'row';
  if (row && BEHIND.includes(id)) {
    await work(page).locator('[data-work="more"]').click();
    await page.getByRole('menu').locator(`[data-work="${id}"]`).click();
  } else await workButton(page, id).click();
}

/** The photo is calculated, and shown. */
export const idle = (page: Page, timeout = 30_000) =>
  notBusy(page, { timeout });

type Kept = { __pictures?: Record<string, ImageData> };

/** Keeps the finished picture in the page, by a name, to compare. */
export async function keepPicture(page: Page, name: string) {
  const { base64, mimeType } = await exported(page);
  await page.evaluate(
    async ({ base64, mimeType, name }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(
        new Blob([bytes], { type: mimeType }),
        { premultiplyAlpha: 'none', colorSpaceConversion: 'none' },
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const host = window as unknown as Kept;
      host.__pictures = {
        ...host.__pictures,
        [name]: context.getImageData(0, 0, bitmap.width, bitmap.height),
      };
    },
    { base64, mimeType, name },
  );
}

/** A box of pixels: left, top, right, bottom, the last two past it. */
export type Box = [left: number, top: number, right: number, bottom: number];

/** How two kept pictures of a size differ: how many pixels, the box round them, and how many of them are outside `within`, and by how much. */
export const apart = (page: Page, a: string, b: string, within?: Box) =>
  page.evaluate(
    ({ a, b, within }) => {
      const kept = (window as unknown as Kept).__pictures ?? {};
      const [one, two] = [kept[a], kept[b]];
      if (one.width !== two.width || one.height !== two.height) {
        return { sizes: [one.width, one.height, two.width, two.height] };
      }
      const box = [one.width, one.height, 0, 0];
      let count = 0;
      let outside = 0;
      let outsideMost = 0;
      let most = 0;
      for (let y = 0; y < one.height; y++) {
        for (let x = 0; x < one.width; x++) {
          const i = (y * one.width + x) * 4;
          let off = 0;
          // As much of each color as shows: where nothing does it is any.
          for (let c = 0; c < 4; c++) {
            const [a, b] = [one, two].map(({ data }) =>
              c === 3 ? data[i + 3] : (data[i + c] * data[i + 3]) / 255,
            );
            off = Math.max(off, Math.abs(a - b));
          }
          if (!off) continue;
          count++;
          most = Math.max(most, off);
          box[0] = Math.min(box[0], x);
          box[1] = Math.min(box[1], y);
          box[2] = Math.max(box[2], x + 1);
          box[3] = Math.max(box[3], y + 1);
          if (
            within &&
            (x < within[0] || y < within[1] || x >= within[2] || y >= within[3])
          ) {
            outside++;
            outsideMost = Math.max(outsideMost, off);
          }
        }
      }
      return { count, outside, outsideMost, most, box };
    },
    { a, b, within },
  );

/** The box round all the selection covers, its soft edge too, as its mask at full size has it. */
export const coveredBox = (page: Page): Promise<Box> =>
  page.evaluate(async () => {
    const mask = await (
      window as unknown as {
        __photoE2E: {
          selectionMask(): Promise<{
            width: number;
            height: number;
            data: Uint8Array;
          }>;
        };
      }
    ).__photoE2E.selectionMask();
    const { width, height, data } = mask;
    const box: [number, number, number, number] = [width, height, 0, 0];
    for (let p = 0; p < data.length; p++) {
      // What counts as covered where masks are measured.
      if (data[p] <= 8) continue;
      const x = p % width;
      const y = (p - x) / width;
      box[0] = Math.min(box[0], x);
      box[1] = Math.min(box[1], y);
      box[2] = Math.max(box[2], x + 1);
      box[3] = Math.max(box[3], y + 1);
    }
    return box;
  });

/**
 * How two kept pictures differ by what is selected now: how many pixels,
 * how many of them are more than `by` px from all of the selection, however
 * faint, and how many are where all of it is in.
 */
export const apartBy = (page: Page, a: string, b: string, by = 0) =>
  page.evaluate(
    async ({ a, b, by }) => {
      const { __pictures: kept = {}, __photoE2E } =
        window as unknown as Kept & {
          __photoE2E: {
            selectionMask(): Promise<{
              width: number;
              height: number;
              data: Uint8Array;
            }>;
          };
        };
      const [one, two] = [kept[a], kept[b]];
      const { width, height, data } = await __photoE2E.selectionMask();
      if (one.width !== width || two.width !== width) {
        throw new Error('The pictures are not as large as what is selected.');
      }
      const near = new Uint8Array(width * height);
      const reach = Math.ceil(by);
      for (let p = 0; p < data.length; p++) {
        if (!data[p]) continue;
        const x = p % width;
        const y = (p - x) / width;
        for (let dy = -reach; dy <= reach; dy++) {
          for (let dx = -reach; dx <= reach; dx++) {
            if (dx * dx + dy * dy > by * by) continue;
            const [i, j] = [x + dx, y + dy];
            if (i >= 0 && j >= 0 && i < width && j < height) {
              near[j * width + i] = 1;
            }
          }
        }
      }
      let [count, outside, inside] = [0, 0, 0];
      for (let p = 0; p < near.length; p++) {
        const i = p * 4;
        if (
          one.data[i] === two.data[i] &&
          one.data[i + 1] === two.data[i + 1] &&
          one.data[i + 2] === two.data[i + 2] &&
          one.data[i + 3] === two.data[i + 3]
        ) {
          continue;
        }
        count++;
        if (!near[p]) outside++;
        if (data[p] === 255) inside++;
      }
      return { count, outside, inside };
    },
    { a, b, by },
  );

/** Pixels of a kept picture. */
export const pixelsOf = (page: Page, name: string, at: readonly XY[]) =>
  page.evaluate(
    ({ name, at }) => {
      const picture = (window as unknown as Kept).__pictures?.[name];
      if (!picture) throw new Error(`no picture ${name}`);
      return at.map(([x, y]) => {
        const i = (Math.floor(y) * picture.width + Math.floor(x)) * 4;
        return [...picture.data.slice(i, i + 4)];
      });
    },
    { name, at },
  );

/** Draws round a box with the lasso in hand. */
export async function lassoRound(
  page: Page,
  [left, top, right, bottom]: Box,
  size: XY = THINGS_SIZE,
) {
  const corners: XY[] = [
    [left, top],
    [right, top],
    [right, bottom],
    [left, bottom],
  ];
  const points = await Promise.all(
    corners.map((corner) => onScreen(page, size, corner)),
  );
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const point of [...points.slice(1), points[0]]) {
    await page.mouse.move(...point, { steps: 8 });
  }
  await page.mouse.up();
}

/** Every step of the photo, bottom first, as an agent reads it: its tool, and whether it is on a layer. */
export async function stepsNow(page: Page) {
  const { data } = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  type Row = {
    stepId?: string;
    toolId?: string;
    name?: string;
    values?: Record<string, unknown>;
    contains?: Row[];
  };
  const all = (rows: Row[]): Row[] =>
    rows.flatMap((row) => [...all(row.contains ?? []), row]);
  const { layers, canvas } = data as { layers: Row[]; canvas?: Row[] };
  return all([...(canvas ?? []), ...layers]).filter((row) => row.toolId);
}

export const toolsNow = async (page: Page) =>
  (await stepsNow(page)).map(({ toolId }) => toolId);

/** The photo of things opened from a file on the disk, so its work opens again by itself; what the models ran. */
export async function openKept(
  page: Page,
  file: TestFile = thingsPhoto(),
  stands: Parameters<typeof standInFoundModels>[1] = {},
) {
  const models = await standInFoundModels(page, stands);
  await keepModels(
    page,
    keptFinders(['cutout', 'sky', 'depth', 'objects', 'people', 'erase']),
  );
  await start(page);
  await modelsKept(page);
  await openFromDisk(page, file);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
  return models;
}

/** The work kept, and opened again by its address. */
export async function openAgain(page: Page) {
  // It is kept once it rests.
  await page.waitForTimeout(1500);
  await reopened(page);
}

/** Turns the column to the selection again, by the title's list. */
export async function selectionAgain(page: Page) {
  if (await work(page).count()) return;
  await title(page).getByRole('button').click();
  await page.getByRole('menuitem', { name: /^(Selection|영역)/ }).click();
  await expect(work(page)).toBeVisible();
  // The list gives the keyboard back as it goes.
  await expect(page.getByRole('menu')).toHaveCount(0);
  await settle(page);
}
