import type { Page } from '@playwright/test';

import { blank, onScreen, type XY } from './area-draw';
import { addLayer, exported } from './engine/agent';
import { expect, settle, ui } from './fixtures';
import { MOD } from './pen';
import { retouched } from './retouch';

/*
 * A hand typing in texts on the photo (docs/build/items/S-60.md): what the
 * text says and how it is set, where the caret is, and which letters are
 * picked.
 */

export const SIZE: XY = [1200, 800];

type Run = { start: number; end: number; [key: string]: unknown };

/** What the keyboard is on while a text is typed in. */
export const field = (page: Page) => page.locator('[data-typing-field]');

/** The texts of the photo, the lowest first. */
export const texts = async (page: Page) =>
  (await retouched(page))
    .filter(({ kind }) => kind === 'text')
    .map(({ id, values }) => ({
      id,
      values,
      text: String(values.text ?? ''),
      runs: (values.runs as Run[] | undefined) ?? [],
    }));
export const said = async (page: Page) =>
  (await texts(page)).map(({ text }) => text);

/** An empty canvas with the text tool in hand. */
export async function textOn(page: Page, size: XY = SIZE) {
  await blank(page, ...size);
  await expect(ui(page).stage).toBeVisible();
  await page.keyboard.press('t');
  await expect(page.getByLabel('Type on the photo')).toBeAttached();
}

/**
 * Which letter the caret is before, and its line on the screen; null while
 * letters are picked. Read at once: it is drawn anew wherever it goes.
 */
export const caret = (page: Page) =>
  page.evaluate(() => {
    const line = document.querySelector<SVGElement>('[data-caret]');
    if (!line) return null;
    const { x, y, width, height } = line.getBoundingClientRect();
    return { at: Number(line.dataset.caret), x, y, width, height };
  });
export const caretAt = async (page: Page) => (await caret(page))?.at ?? null;

/** The letters picked, "from-to". */
export const picked = (page: Page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-letters-picked]')
        ?.getAttribute('data-letters-picked') ?? null,
  );

/** A text put there by an agent, selected. */
export async function textThere(page: Page, values: object) {
  const { stepId } = await addLayer(page, 'layer:text', {
    position: 'free',
    color: '#000000',
    font: 'sans',
    ...values,
  });
  return String(stepId);
}

/** Once nothing is being drawn any more. */
export async function drawn(page: Page) {
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await settle(page);
}

/** Where what is red in the picture is, its middle and its box in the photo's pixels. */
export async function redIn(page: Page) {
  const { bytes } = await exported(page);
  const found = await page.evaluate(async (data) => {
    const file = await fetch(`data:image/png;base64,${data}`);
    const bitmap = await createImageBitmap(await file.blob());
    const { width, height } = bitmap;
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(bitmap, 0, 0);
    const { data: px } = context.getImageData(0, 0, width, height);
    let [n, sx, sy] = [0, 0, 0];
    let [left, top, right, bottom] = [width, height, 0, 0];
    for (let i = 0; i < px.length; i += 4) {
      if (px[i] < 150 || px[i + 1] > 90 || px[i + 2] > 90) continue;
      const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
      n += 1;
      sx += x;
      sy += y;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
    return n ? { x: sx / n, y: sy / n, left, top, right, bottom } : null;
  }, bytes.toString('base64'));
  if (!found) throw new Error('nothing red');
  return found;
}

export const at = (page: Page, [x, y]: XY, size: XY = SIZE) =>
  onScreen(page, size, [x - 0.5, y - 0.5]);
export const press = async (page: Page, to: XY, clickCount = 1) =>
  page.mouse.click(...(await at(page, to)), { clickCount });
export const undo = (page: Page) => page.keyboard.press(`${MOD}+z`);
