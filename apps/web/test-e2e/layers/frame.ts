import type { Locator, Page } from '@playwright/test';
import { expect, openWithPicker, photo, settle, test, ui } from '../fixtures';
import {
  boxAt,
  closeValues,
  onPhoto,
  openValues,
  put,
  takePhotoTool,
} from '../screens/column';

/*
 * The room the editor leaves the photo (docs/build/items/S-01.md, "사진
 * 크기"), for the desktop's, the tablet's and the phone's tests of it.
 */

export const SHAPES = [
  ['3:2', 3000, 2000],
  ['16:9', 3200, 1800],
  ['2:3', 2000, 3000],
] as const;

/** What is over the photo, looked at on a grid of places, whatever it is. */
const over = (page: Page) =>
  ui(page).stage.evaluate((photo) => {
    const box = photo.getBoundingClientRect();
    const found = new Set<string>();
    for (let row = 0; row < 24; row++) {
      for (let column = 0; column < 24; column++) {
        const at = document.elementFromPoint(
          box.left + ((column + 0.5) / 24) * box.width,
          box.top + ((row + 0.5) / 24) * box.height,
        );
        if (at && !at.closest('[data-stage]')) {
          found.add(at.outerHTML.slice(0, 120));
        }
      }
    }
    return [...found];
  });

/** A size, or "888×592". */
type Size = readonly [number, number] | string;

/** Fails when the photo isn't the size its window leaves it, or something is over it. */
export async function expectRoom(page: Page, size: Size, where: string) {
  const [wide, tall] =
    typeof size === 'string' ? size.split('×').map(Number) : size;
  const box = await ui(page).stage.boundingBox();
  const { width = 0, height = 0 } = box ?? {};
  const said = `${where}: ${width}×${height} for ${wide}×${tall}`;
  expect(Math.abs(width - wide), said).toBeLessThanOrEqual(2);
  expect(Math.abs(height - tall), said).toBeLessThanOrEqual(2);
  expect(await over(page), where).toEqual([]);
}

/** Opens a photo of each shape, named by its place in `SHAPES`. */
export const openShapes = (page: Page) =>
  openWithPicker(
    page,
    SHAPES.map(([, width, height], index) =>
      photo(`${index}.png`, width, height),
    ),
  );

/** Shows one of them, from the strip. */
export async function showShape(page: Page, index: number) {
  await page
    .locator('[data-strip]')
    .getByRole('button', { name: `${index}.png`, exact: true })
    .click();
  await expect(
    ui(page).stage.getByText(`${index}.png`, { exact: true }),
  ).toBeVisible();
  await settle(page);
}

/** What of the window's height is left to the photo. */
export const share = async (page: Page) => {
  const [photo, stage] = [
    await page.locator('[data-stage]').boundingBox(),
    page.viewportSize(),
  ];
  const { top, bottom } = await page
    .locator('[data-stage]')
    .evaluate((each) => {
      const style = getComputedStyle(each);
      return {
        top: Number.parseFloat(style.paddingTop),
        bottom: Number.parseFloat(style.paddingBottom),
      };
    });
  if (!photo || !stage) throw new Error('not laid out');
  return (photo.height - top - bottom) / stage.height;
};

/** A phone's window of one size: the room of each shape as it opens, whatever is in hand, and with its sheet up. */
export function onAPhone(
  [width, height]: readonly [number, number],
  usual: readonly string[],
  sheet: readonly string[],
) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    for (const [index, [shape, wide, tall]] of SHAPES.entries()) {
      test(`a ${shape} photo has its room, whatever is taken, set or closed`, async ({
        page,
      }) => {
        await page.goto('/');
        await openWithPicker(page, [photo('photo.png', wide, tall)]);
        const { dock, stage } = ui(page);
        await settle(page);
        await expectRoom(page, usual[index], 'as it opens');
        const first = await stage.boundingBox();
        for (const name of ['Brush', 'Erase']) {
          if (name === 'Brush') {
            await dock.getByRole('button', { name }).click();
          } else await takePhotoTool(page, name);
          await settle(page);
          expect(await stage.boundingBox(), name).toEqual(first);
          expect(await share(page), name).toBeGreaterThanOrEqual(
            height < 700 ? 0.45 : 0.5,
          );
          await page.keyboard.press('Escape');
        }
        await openValues(page);
        await expectRoom(page, sheet[index], 'its values up');
        expect(await share(page)).toBeGreaterThanOrEqual(0.4);
        await closeValues(page);
        await settle(page);
        expect(await stage.boundingBox(), 'closed').toEqual(first);

        // Crop's sheet is lower: the photo is never smaller for it.
        await takePhotoTool(page, 'Crop');
        await settle(page);
        const cropping = await stage.boundingBox();
        const least = Number(sheet[index].split('×')[1]);
        expect(cropping?.height).toBeGreaterThanOrEqual(least - 2);
        await page.keyboard.press('Escape');
        await settle(page);
        expect(await stage.boundingBox(), 'Crop closed').toEqual(first);

        // What is selected never moves it: the sheet follows it.
        await put(page, 'layer:shape', boxAt(0.3, 0.3));
        await settle(page);
        // As large to the pixel: its first picture is a smaller copy.
        const shaped = await stage.boundingBox();
        for (const side of ['x', 'y', 'width', 'height'] as const) {
          expect(
            Math.abs((shaped?.[side] ?? 0) - (first?.[side] ?? 0)),
            `a shape, ${side}`,
          ).toBeLessThan(0.5);
        }
      });
    }
  });
}

/** What stands over the stage's part of the photo and would take a press. */
const inTheWay = (page: Page) =>
  page.locator('[data-stage]').evaluate((stage) => {
    const box = stage.getBoundingClientRect();
    const found = new Set<string>();
    for (let row = 0; row < 24; row++) {
      for (let column = 0; column < 24; column++) {
        const at = document.elementFromPoint(
          box.left + ((column + 0.5) / 24) * box.width,
          box.top + ((row + 0.5) / 24) * box.height,
        );
        if (at && !stage.contains(at)) found.add(at.outerHTML.slice(0, 120));
      }
    }
    return [...found];
  });

/**
 * Zoomed in, the photo runs under what always stands over the stage:
 * `parts` of it, and whatever else is there, are out of its way for as long
 * as something on it is dragged, then back where they were. Fitted, nothing
 * lies over it, and nothing leaves.
 */
export async function expectAside(
  page: Page,
  parts: (page: Page) => Record<string, Locator>,
) {
  await openShapes(page);
  await showShape(page, 0);
  await put(page, 'layer:shape', boxAt(0.45, 0.45, 0.1));
  await settle(page);
  const all = Object.entries(parts(page));
  const seen = async () => {
    await settle(page);
    const out: Record<string, unknown> = {};
    for (const [name, part] of all) {
      out[name] = {
        box: await part.boundingBox(),
        opacity: await part.evaluate((each) => getComputedStyle(each).opacity),
      };
    }
    return out;
  };
  const drag = async (during: () => Promise<void>) => {
    const at = await onPhoto(page, 0.5, 0.5);
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + 12, at.y + 8, { steps: 4 });
    await during();
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await page.mouse.up();
  };

  const there = await seen();
  await drag(async () => expect(await seen()).toEqual(there));
  expect(await seen()).toEqual(there);

  const view = ui(page).editor.locator('[data-zoom]');
  const fitted = Number(await view.getAttribute('data-zoom'));
  for (let step = 0; step < 6; step++) {
    await page.keyboard.press('ControlOrMeta+=');
  }
  await expect
    .poll(async () => Number(await view.getAttribute('data-zoom')))
    .toBeGreaterThan(fitted * 2);
  // Under all of it, it would take the press.
  expect((await inTheWay(page)).length).toBeGreaterThan(0);
  expect(await seen()).toEqual(there);
  await drag(async () => {
    await settle(page);
    for (const [name, part] of all) {
      await expect(part, name).toHaveCSS('opacity', '0');
    }
    expect(await inTheWay(page)).toEqual([]);
  });
  for (const [name, part] of all) {
    await expect(part, name).toHaveCSS('opacity', '1');
  }
  expect(await seen()).toEqual(there);
}
