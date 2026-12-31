import type { Locator, Page } from '@playwright/test';

import {
  call,
  decode,
  exported,
  openImage,
  pasteFile,
  photoOf,
} from '../engine/agent';
import { zipped } from '../engine/models/kept';
import { expect, type TestFile } from '../fixtures';

/*
 * The buttons that straighten a photo by themselves
 * (docs/build/items/S-27.md) for their tests in any window.
 */

type Step = { stepId: string; toolId: string; values: Record<string, unknown> };

export const canvasOf = async (page: Page): Promise<Step[]> =>
  ((await photoOf(page, null, 'layers')) as { canvas?: Step[] }).canvas ?? [];
export const lensOf = async (page: Page) =>
  (await canvasOf(page)).find(
    ({ toolId }) => toolId === 'layer:lens-correction',
  );

/** The lens correction's three sliders, 0 where there is none, and whether an Upright is on. */
export async function slidersOf(page: Page) {
  const { values = {} } = (await lensOf(page)) ?? {};
  return {
    rotate: Number(values.rotate ?? 0),
    vertical: Number(values.vertical ?? 0),
    horizontal: Number(values.horizontal ?? 0),
    upright: values.upright ?? 'off',
  };
}

/** The line under the buttons that says what was found (what its faces said is under theirs). */
export const saidIn = (where: Locator) =>
  where.locator('p[role="status"]:not([data-fitted])');

/** Presses one of them; until what it found is said. */
export async function pressWay(where: Locator, name: string) {
  await where.getByRole('button', { name, exact: true }).click();
  await expect(where.locator('[aria-busy="true"]')).toHaveCount(0, {
    timeout: 20_000,
  });
  const said = saidIn(where);
  await expect(said).not.toBeEmpty();
  return said;
}

/** The files a project file holds: they are stored as they are. */
function unzipped(zip: Buffer) {
  const files: { name: string; bytes: Buffer }[] = [];
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let at = zip.readUInt32LE(end + 16);
  for (let k = zip.readUInt16LE(end + 10); k > 0; k--) {
    const [size, name, extra, note, start] = [
      zip.readUInt32LE(at + 20),
      zip.readUInt16LE(at + 28),
      zip.readUInt16LE(at + 30),
      zip.readUInt16LE(at + 32),
      zip.readUInt32LE(at + 42),
    ];
    const from =
      start + 30 + zip.readUInt16LE(start + 26) + zip.readUInt16LE(start + 28);
    files.push({
      name: zip.toString('utf8', at + 46, at + 46 + name),
      bytes: zip.subarray(from, from + size),
    });
    at += 46 + name + extra + note;
  }
  return files;
}

/**
 * Opens a photo whose Lens correction has an Upright of before on, measured
 * each time it is drawn: from a project file, as none of the ways to ask
 * for one leaves it on.
 */
export async function openOldUpright(
  page: Page,
  photo: TestFile,
  upright: 'auto' | 'level' | 'vertical' | 'full',
) {
  await openImage(page, photo);
  await call(page, 'add_layer', {
    photoId: null,
    toolId: 'layer:lens-correction',
    values: { upright: 'guided' },
    layerId: null,
  });
  const { bytes } = await exported(page, { format: 'project' });
  await call(page, 'close_photo', { photoId: null });
  const files = unzipped(bytes).map(({ name, bytes }) => ({
    name,
    bytes:
      name === 'project.json'
        ? Buffer.from(
            bytes
              .toString('utf8')
              .replaceAll('"upright":"guided"', `"upright":"${upright}"`),
          )
        : bytes,
  }));
  // A window that keeps nothing has a share of the machine's memory for its
  // disk, on a small one less than the margin a project is opened past.
  await page.evaluate(() => {
    navigator.storage.estimate = async () => ({ quota: 2 ** 40, usage: 0 });
  });
  await pasteFile(page, {
    name: 'old.toollyst',
    mimeType: '',
    buffer: zipped(files),
  });
  await expect.poll(async () => (await slidersOf(page)).upright).toBe(upright);
}

/** How far a button's left edge stands out from what is beside it, as it is drawn (WCAG's ratio). */
export async function edgeContrast(page: Page, button: Locator) {
  const box = await button.boundingBox();
  if (!box) throw new Error('no button');
  const [x, y] = [Math.round(box.x), Math.round(box.y + box.height / 2)];
  const shot = await page.screenshot({
    clip: { x: x - 4, y, width: 8, height: 1 },
  });
  const { pixels } = await decode(
    page,
    { mimeType: 'image/png', base64: shot.toString('base64') },
    Array.from({ length: 8 }, (_, k): [number, number] => [(k + 0.5) / 8, 0.5]),
  );
  const light = ([r, g, b]: readonly number[]) => {
    const [lr, lg, lb] = [r, g, b].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb + 0.05;
  };
  const beside = light(pixels[0]);
  return Math.max(
    ...pixels.slice(1).map((pixel) => {
      const at = light(pixel);
      return Math.max(at, beside) / Math.min(at, beside);
    }),
  );
}
