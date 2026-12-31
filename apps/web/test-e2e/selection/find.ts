import type { Page } from '@playwright/test';
import { keepModels, modelsKept, openImage, start } from '../engine/agent';
import {
  type FoundModel,
  keptFinders,
  standInFoundModels,
} from '../files/found-models';
import { expect, settle, stubFaceModel, type TestFile, ui } from '../fixtures';
import { thingsPhoto } from '../things';
import { areaStage, onScreen, title, type XY } from './area-draw';
import { edgeThere, maskOf } from './selection';

/*
 * A hand on the tools that find (docs/build/items/S-21.md), for their
 * desktop, tablet and phone tests: a photo of things whose answers are
 * known, the buttons and tools, and what is painted before a press.
 */

export const THINGS_SIZE: XY = [600, 400];

/** Two people the stand-in finds, whatever the photo. */
const FACES = [
  { x: 0.3, y: 0.3, size: 0.2 },
  { x: 0.7, y: 0.3, size: 0.2 },
];

/** Opens the photo of things, the models of `items` on the device. */
export async function openThings(
  page: Page,
  {
    items = ['cutout', 'sky', 'depth', 'objects', 'people'],
    faces = FACES,
    path,
    scale = 1,
    file = thingsPhoto('things.png', scale),
    ...stands
  }: {
    items?: readonly string[];
    /** The people found; `[]`: nobody is in the photo. */
    faces?: typeof FACES;
    path?: string;
    scale?: number;
    /** Another photo than that of things. */
    file?: TestFile;
    hold?: Partial<Record<FoundModel, number>>;
    fail?: readonly FoundModel[];
  } = {},
) {
  const models = await standInFoundModels(page, stands);
  await stubFaceModel(page, faces);
  await keepModels(page, keptFinders(items));
  await start(page, path);
  await modelsKept(page);
  await openImage(page, file);
  await expect(ui(page).stage).toBeVisible();
  await settle(page);
  return models;
}

export type FindTool =
  | 'select-people'
  | 'select-object'
  | 'select-color'
  | 'depth-range';

/** One of the group's tools, by its tile or chip. */
export const areaTool = (page: Page, id: string) =>
  ui(page).column.locator(`[data-area-tool="${id}"]`);

/** Takes a tool that finds, from its tile in the column. */
export async function takeFinder(page: Page, id: FindTool) {
  if (!(await areaStage(page).count())) await page.keyboard.press('m');
  await areaTool(page, id).click();
  await expect(areaTool(page, id)).toHaveAttribute('aria-pressed', 'true');
}

/** All the options of the tool in hand, in view: on a phone, from its row. */
export async function openOptions(page: Page) {
  const { column, editor } = ui(page);
  if (await column.isVisible()) return;
  await editor.getByRole('button', { name: 'Options', exact: true }).tap();
  await expect(column).toBeVisible();
  await settle(page);
}

/** What a press alone finds: its button. */
export const finder = (page: Page, thing: 'subject' | 'background' | 'sky') =>
  ui(page).editor.locator(`[data-find="${thing}"]`);

/** What is being looked for, over the stage. */
export const finding = (page: Page) => page.locator('[data-finding]');

/** The card of models something takes, by how they stand. */
export const modelsCard = (page: Page) =>
  ui(page).editor.locator('[data-models-card]');

/** Whether the photo was read for the tool in hand: its pointer is its own again. */
export const readThere = (page: Page) =>
  expect
    .poll(() =>
      areaStage(page).evaluate((stage) => (stage as HTMLElement).style.cursor),
    )
    .not.toBe('progress');

/** What is painted on the photo shown. */
export const paintedOn = (page: Page) =>
  page.locator('[data-stage] [data-painted]:not([inert] *)');

export const paintedThere = (page: Page) =>
  expect(paintedOn(page)).toHaveAttribute('data-painted', 'there');

export async function hover(page: Page, at: XY, size = THINGS_SIZE) {
  await page.mouse.move(...(await onScreen(page, size, at)));
}

export async function press(page: Page, at: XY, size = THINGS_SIZE) {
  await page.mouse.click(...(await onScreen(page, size, at)));
}

/**
 * Picks by hand something else than what is selected, and waits for its
 * answer: until that comes, what was selected before is there, with its
 * line and its name.
 */
export async function picks(page: Page, pick: () => Promise<unknown>) {
  const selected = async () => (await maskOf(page))?.digest;
  const before = await selected();
  await pick();
  await expect.poll(selected).not.toBe(before);
  await edgeThere(page);
}

export const expectTitle = (page: Page, shape: string) =>
  expect(title(page)).toHaveText(`Selection · ${shape}`);

/** Keeps which pixels of the photo are painted now (their middles), to compare with what is picked. */
export function notePainted(page: Page, [width, height] = THINGS_SIZE) {
  return paintedOn(page).evaluate(
    (box, [width, height]) => {
      const shown = [...box.querySelectorAll('canvas')].find(
        (canvas) => canvas.style.opacity === '1',
      );
      if (!shown) throw new Error('Nothing is painted.');
      const copy = new OffscreenCanvas(shown.width, shown.height);
      const context = copy.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(shown, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      const picture = box.getBoundingClientRect();
      const on = shown.getBoundingClientRect();
      const ratio = shown.width / on.width;
      const painted = new Uint8Array(width * height);
      let count = 0;
      for (let y = 0; y < height; y++) {
        const top = picture.top + ((y + 0.5) * picture.height) / height;
        const row = Math.floor((top - on.top) * ratio);
        for (let x = 0; x < width; x++) {
          const left = picture.left + ((x + 0.5) * picture.width) / width;
          const column = Math.floor((left - on.left) * ratio);
          const at = (row * shown.width + column) * 4;
          const [red, green, , alpha] = data.subarray(at, at + 4);
          // By half or more; the white line round it is not in it.
          if (alpha < 50 || (alpha === 255 && red > 240 && green > 240)) {
            continue;
          }
          painted[y * width + x] = 1;
          count++;
        }
      }
      (window as unknown as { __painted: Uint8Array }).__painted = painted;
      return count;
    },
    [width, height] as const,
  );
}

/** How much of what was painted (`notePainted`) and what is selected are both: their overlap over either. */
export const paintedAsPicked = (page: Page) =>
  page.evaluate(async () => {
    const host = window as unknown as {
      __painted: Uint8Array;
      __photoE2E: { selectionMask(): Promise<{ data: Uint8Array } | null> };
    };
    const mask = await host.__photoE2E.selectionMask();
    if (!mask) return 0;
    let [both, either] = [0, 0];
    host.__painted.forEach((painted, p) => {
      const picked = mask.data[p] >= 128;
      if (painted && picked) both++;
      if (painted || picked) either++;
    });
    return both / either;
  });
