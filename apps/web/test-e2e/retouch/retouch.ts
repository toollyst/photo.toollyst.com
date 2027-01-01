import type { Page } from '@playwright/test';
import { call } from '../engine/agent';
import {
  expect,
  notBusy,
  openWithPicker,
  pixelPng,
  settle,
  ui,
} from '../fixtures';
import { steps } from '../screens/add-sheet';
import { onScreen, type XY } from '../selection/area-draw';

/*
 * A hand that mends the photo (docs/build/items/S-30.md): the photo it
 * mends, its strokes, and what the stage shows of them.
 */

export type Rgb = [number, number, number];

export const WALL: XY = [900, 600];
/** Black spots on the wall, and how wide each is. */
export const SPOTS: XY[] = [
  [300, 200],
  [450, 380],
  [620, 180],
  [700, 420],
];
export const SPOT = 7;

const inSpot = (x: number, y: number) =>
  SPOTS.some(([sx, sy]) => (x - sx) ** 2 + (y - sy) ** 2 <= SPOT ** 2);

/** A wall lit from the left with a fine grain, black spots on it. */
export const wallAt = (x: number, y: number): Rgb => {
  if (inSpot(x, y)) return [0, 0, 0];
  const grain = ((x * 7 + y * 13) % 11) + (((x * 3) ^ (y * 5)) % 64) / 16;
  return [90 + x / 12 + grain, 80 + x / 15 + grain, 120 + y / 12 + grain];
};

/** Opens a photo made of its pixels. */
export async function openPixels(
  page: Page,
  [width, height]: XY,
  at: (x: number, y: number) => Rgb,
  name = 'wall.png',
  path = '/',
) {
  await page.goto(path);
  await openWithPicker(page, [
    { name, mimeType: 'image/png', buffer: pixelPng(width, height, at) },
  ]);
  await settle(page);
}

export const openWall = (page: Page) => openPixels(page, WALL, wallAt);

export type RetouchTool =
  | 'erase'
  | 'heal'
  | 'clone'
  | 'patch'
  | 'dodge'
  | 'rub';
const KEYS: Partial<Record<RetouchTool, string>> = {
  erase: 'j',
  heal: 'Shift+J',
  clone: 's',
  dodge: 'd',
};

export const retouchStage = (page: Page) =>
  page.locator('[data-retouch-stage]');

/** Takes a retouching tool, by its key, or from the others where it has none. */
export async function takeRetouch(page: Page, tool: RetouchTool) {
  const key = KEYS[tool];
  if (key) await page.keyboard.press(key);
  else {
    await page.keyboard.press('Shift+J');
    await ui(page).column.locator(`[data-group-tool="${tool}"]`).click();
  }
  await expect(retouchStage(page)).toBeVisible();
}

/** A line of the options with a number: the brush's size and the like. */
export async function setLine(page: Page, name: string, value: number) {
  const field = ui(page)
    .column.locator('[data-value]')
    .filter({ hasText: name })
    .getByRole('textbox')
    .or(
      ui(page)
        .column.locator('[data-value]')
        .filter({ hasText: name })
        .getByRole('spinbutton'),
    )
    .first();
  await field.fill(String(value));
  await field.press('Enter');
  // The keys are the tool's again.
  await field.blur();
  await expect(field, name).toHaveValue(String(value));
}

/** Presses on a pixel of the photo. */
export async function press(
  page: Page,
  size: XY,
  at: XY,
  how: { alt?: boolean } = {},
) {
  if (how.alt) await page.keyboard.down('Alt');
  await page.mouse.click(...(await onScreen(page, size, at)));
  if (how.alt) await page.keyboard.up('Alt');
}

/** Paints through pixels of the photo. */
export async function stroke(
  page: Page,
  size: XY,
  points: readonly XY[],
  { hold = false, steps = 6 }: { hold?: boolean; steps?: number } = {},
) {
  const [first, ...rest] = await Promise.all(
    points.map((point) => onScreen(page, size, point)),
  );
  await page.mouse.move(...first);
  await page.mouse.down();
  for (const point of rest) await page.mouse.move(...point, { steps });
  if (!hold) await page.mouse.up();
}

/** What a hand painted and the photo isn't drawn with yet. */
export const strokesOver = (page: Page) =>
  page.locator('canvas[data-strokes-over]');

/** The photo is drawn with all that was painted, and the stage shows it. */
export async function drawn(page: Page) {
  await expect(strokesOver(page)).toHaveCount(0, { timeout: 30_000 });
  await notBusy(page, {
    timeout: 30_000,
  });
}

/** The steps of the photo as an agent reads them, the lowest first, and all that was set of them. */
export async function retouched(page: Page): Promise<Retouched[]> {
  const out: Retouched[] = [];
  for (const { stepId = '', toolId } of await steps(page)) {
    const read = (await call(page, 'get_photo', {
      photoId: null,
      detail: stepId,
    }).catch(async (error) => {
      // Gone since it was listed: what is taken back goes when it is told.
      const now = await steps(page);
      if (now.some((step) => step.stepId === stepId)) throw error;
      return null;
    })) as { values?: Record<string, unknown> } | null;
    if (!read) continue;
    const { values = {} } = read;
    out.push({
      id: stepId,
      kind: String(toolId).replace('layer:', ''),
      values,
      strokes: (values.strokes as Stroked[] | undefined) ?? [],
    });
  }
  return out;
}

export type Retouched = {
  id: string;
  kind: string;
  values: Record<string, unknown>;
  strokes: Stroked[];
};

export type Stroked = {
  erase: boolean;
  size: number;
  points: number[];
  from?: { x: number; y: number };
  fromTransform?: { width: number; height: number; angle: number };
  found?: number;
  cover?: number;
  tone?: string;
  mode?: string;
  range?: string;
  pressure?: number[];
};

/** Nothing selected of the layers: the photo is what is worked on. */
export const nothingSelected = (page: Page) =>
  call(page, 'select', { photoId: null, id: 'source', same: null });

/** The colors the stage shows at pixels of the photo, as the screen has them. */
export async function shownAt(page: Page, size: XY, places: readonly XY[]) {
  const points = await Promise.all(
    places.map((place) => onScreen(page, size, place)),
  );
  const shot = await page.screenshot();
  return page.evaluate(
    async ({ data, points }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes]));
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const ratio = bitmap.width / window.innerWidth;
      return points.map(([x, y]) => [
        ...context
          .getImageData(Math.floor(x * ratio), Math.floor(y * ratio), 1, 1)
          .data.slice(0, 3),
      ]) as [number, number, number][];
    },
    { data: shot.toString('base64'), points },
  );
}

/** The most two lists of colors are apart. */
export const mostApart = (a: readonly number[][], b: readonly number[][]) =>
  Math.max(
    ...a.flatMap((color, i) => color.map((n, c) => Math.abs(n - b[i][c]))),
  );
