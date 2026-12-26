import type { Page } from '@playwright/test';

import { areaStage, onScreen, pull, type XY } from './area-draw';
import { call, colorsAt, type Point } from './engine/agent';
import { callTool, expect, settle, ui } from './fixtures';

/*
 * A hand on a layer's mask (docs/build/items/S-24.md), for its desktop,
 * tablet and phone tests: the tool, its strokes, the parts in its list, and
 * what of the finished picture shows.
 */

/** The picture of a layer's mask in the layers' list, by the layer's name (all of it, or a pattern). */
export const rowMask = (page: Page, name: string | RegExp) =>
  page.locator('[data-row-mask]').and(
    page.getByRole('button', {
      name:
        typeof name === 'string'
          ? new RegExp(`^Mask of ${name}(, off)?$`)
          : name,
    }),
  );

/** The rows of the layers' list, and their names: where each is. */
export const rowsNow = (page: Page) =>
  ui(page).layerRows.evaluateAll((rows) =>
    rows.map((row) => {
      const name = row.querySelector('button > span:last-child');
      const [box, text] = [row, name ?? row].map((each) =>
        each.getBoundingClientRect(),
      );
      return [box.top, box.height, text.left, text.width, text.height];
    }),
  );

/** The parts of the mask in hand, as its list has them, the first drawn on top. */
export const parts = (page: Page) =>
  page.locator('[data-mask-row]:not([inert] *)');

/** A part's name in the list. */
export const partNames = (page: Page) =>
  parts(page).evaluateAll((rows) =>
    rows.map(
      (row) =>
        row.querySelector('[aria-pressed]')?.textContent ?? row.textContent,
    ),
  );

/** The mask tool in hand, by its key. */
export async function takeMask(page: Page) {
  await page.keyboard.press('q');
  await expect(maskInHand(page)).toBeVisible();
}

export const maskInHand = (page: Page) =>
  page.getByRole('toolbar', { name: /^(All of the mask|마스크 전체)$/ });

/** Sets the brush's size, in pixels of the photo. */
export async function brushSize(page: Page, pixels: number) {
  const field = ui(page).column.getByRole('spinbutton', {
    name: /^(Brush size|브러시 크기)$/,
  });
  await field.fill(String(pixels));
  await field.press('Enter');
  await field.blur();
}

/** Its softness or strength, %. */
export async function brushShare(
  page: Page,
  name: 'Softness' | 'Strength',
  value: number,
) {
  await page.getByRole('button', { name: 'Brush: softness, strength' }).click();
  const field = page.getByRole('dialog').getByRole('spinbutton', {
    name,
    exact: true,
  });
  await field.fill(String(value));
  await field.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Adds a part from the list of them, combined by `op`; looked for in the layer's own picture or under it where that is asked. */
export async function addPart(
  page: Page,
  what: string,
  op: 'add' | 'subtract' | 'intersect' = 'add',
  lookIn?: 'layer' | 'under',
) {
  await page.locator('[data-add-part]:not([inert] *)').click();
  const list = page.locator('[data-add]:not([inert] *)').first();
  await expect(list).toBeVisible();
  const card = page.getByRole('dialog').filter({ has: list });
  await card.locator(`[data-op="${op}"]`).click();
  if (lookIn) await card.locator(`[data-look-in="${lookIn}"]`).click();
  await card.locator(`[data-add="${what}"]`).click();
  await expect(page.locator('[data-add]')).toHaveCount(0);
}

/** The brush to show with, or to hide. */
export const way = (page: Page, which: 'show' | 'hide') =>
  page.locator(`[data-mask-way="${which}"]:not([inert] *)`);

/** Paints from one pixel of the photo to others, `size` its size. */
export async function rub(page: Page, size: XY, points: readonly XY[]) {
  const at = await Promise.all(
    points.map((point) => onScreen(page, size, point)),
  );
  await pull(page, at.length > 1 ? at : [at[0], at[0]]);
}

/** Nothing is worked out any more, and the photo is shown as it is. */
export async function rested(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 30_000,
  });
  await settle(page);
}

/** All of the photo's layers and every value of them, to tell whether anything of it changed. */
export async function documentNow(page: Page): Promise<string> {
  type Row = { stepId?: string; groupId?: string; contains?: Row[] };
  const read = async (detail: string | null) =>
    (await callTool(page, 'get_photo', { photoId: null, detail }, 'ask')).data;
  const { layers, canvas } = await read(null);
  const ids = [...((canvas as Row[]) ?? []), ...(layers as Row[])].flatMap(
    ({ stepId, groupId }) => stepId ?? groupId ?? [],
  );
  const all: unknown[] = [];
  for (const id of ids) all.push(await read(id));
  return JSON.stringify(all);
}

/** How many edits can be undone. */
export const undos = async (page: Page): Promise<number> =>
  (
    (await call(page, 'history', { photoId: null, action: 'list' }, 'ask')) as {
      done: number;
    }
  ).done;

/** How many areas were drawn by the workers so far, for a mask, its cover or its picture in the list. */
export async function areasDrawn(page: Page): Promise<number> {
  const counts = await Promise.all(
    page
      .workers()
      .map((worker) =>
        worker.evaluate(
          () => performance.getEntriesByName('photo:area-mask').length,
        ),
      ),
  );
  return counts.reduce((sum, count) => sum + count, 0);
}

/** How much shows at some places of the photo (0–1), 0–255: of a white fill over black. */
export const shownAt = async (page: Page, points: Point[]) =>
  (await colorsAt(page, points)).map(([red]) => red);

/** What an agent does to a layer's mask with `selection`. */
export const agentOnMask = (
  page: Page,
  layer: string,
  action: string,
  more: Record<string, unknown> = {},
) =>
  call(page, 'selection', {
    photoId: null,
    action,
    layer,
    ids: null,
    amount: null,
    color: null,
    refine: null,
    ...more,
  });

type Masks = {
  __masks?: Record<string, Uint8Array>;
  __photoE2E: { selectionMask(): Promise<{ data: Uint8Array } | null> };
};

/** Keeps what is selected as its mask at full size, by a name, to compare. */
export const keepMask = (page: Page, name: string) =>
  page.evaluate(async (name) => {
    const host = window as unknown as Masks;
    const mask = await host.__photoE2E.selectionMask();
    if (!mask) throw new Error('Nothing is selected.');
    host.__masks = { ...host.__masks, [name]: mask.data };
  }, name);

/** How far two kept masks are from one another at most, and how much is in the first. */
export const masksApart = (page: Page, a: string, b: string) =>
  page.evaluate(
    ([a, b]) => {
      const { __masks: kept = {} } = window as unknown as Masks;
      const [one, two] = [kept[a], kept[b]];
      let most = one.length === two.length ? 0 : 255;
      let sum = 0;
      for (let i = 0; i < one.length; i++) {
        most = Math.max(most, Math.abs(one[i] - two[i]));
        sum += one[i];
      }
      return { most, sum: sum / 255 };
    },
    [a, b],
  );

/** Selects what the mask in hand shows, and keeps that by a name. */
export async function keepHeldMask(page: Page, name: string) {
  await call(page, 'selection', {
    photoId: null,
    action: 'deselect',
    ids: null,
    amount: null,
    color: null,
    refine: null,
  });
  await maskInHand(page).locator('[data-mask-select]').click();
  await expect
    .poll(async () =>
      page.evaluate(
        async () =>
          !!(await (window as unknown as Masks).__photoE2E.selectionMask()),
      ),
    )
    .toBe(true);
  await keepMask(page, name);
}

/** The mask over the photo: its cover, or itself in black and white. */
export const maskOver = (page: Page) =>
  page.locator('[data-stage] [data-mask-over]:not([inert] *)');

export const overThere = (page: Page) =>
  expect(maskOver(page)).toHaveAttribute('data-mask-over', 'there');

/** What is painted over the photo at some of its pixels: [r, g, b, a] each. */
export const overAt = (page: Page, [width, height]: XY, at: readonly XY[]) =>
  maskOver(page).evaluate(
    (box, { width, height, at }) => {
      const shown = [...box.querySelectorAll('canvas')].filter(
        (canvas) => canvas.style.opacity === '1',
      );
      // The sharp one for what is seen lies over the whole one.
      const canvas = shown.at(-1);
      if (!canvas) return null;
      const copy = new OffscreenCanvas(canvas.width, canvas.height);
      const context = copy.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(canvas, 0, 0);
      const picture = box.getBoundingClientRect();
      const on = canvas.getBoundingClientRect();
      return at.map(([x, y]) => {
        const left = picture.left + ((x + 0.5) * picture.width) / width;
        const top = picture.top + ((y + 0.5) * picture.height) / height;
        return [
          ...context.getImageData(
            Math.floor(((left - on.left) * canvas.width) / on.width),
            Math.floor(((top - on.top) * canvas.height) / on.height),
            1,
            1,
          ).data,
        ];
      });
    },
    { width, height, at },
  );

/** What the stage shows at some pixels of the photo, as the screen has it. */
export async function screenAt(
  page: Page,
  size: XY,
  at: readonly XY[],
): Promise<number[][]> {
  const points = await Promise.all(
    at.map((spot) => onScreen(page, size, spot)),
  );
  const image = (await page.screenshot()).toString('base64');
  return page.evaluate(
    async ({ image, points }) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${image}`)).blob(),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      const ratio = bitmap.width / window.innerWidth;
      return points.map(([x, y]) => [
        ...context
          .getImageData(Math.floor(x * ratio), Math.floor(y * ratio), 1, 1)
          .data.slice(0, 3),
      ]);
    },
    { image, points },
  );
}

export { areaStage };
