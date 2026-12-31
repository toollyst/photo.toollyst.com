import type { Page } from '@playwright/test';

import { call } from '../engine/agent';
import { callTool, expect } from '../fixtures';

/*
 * What is selected on the photo, as the tests see it: the line round it on
 * the stage (marching dashes on a canvas a worker draws), and its mask as
 * a fill or a layer's mask would take it.
 */

const NONE = {
  photoId: null,
  how: 'replace',
  xy: null,
  tolerance: null,
  contiguous: null,
  layerId: null,
  range: null,
  colors: null,
  strokes: null,
  channel: null,
  mask: null,
  people: null,
};
const USE = {
  photoId: null,
  ids: null,
  amount: null,
  color: null,
  refine: null,
};

/** Selects as an agent does; proposes it in `propose`. */
export const selectArea = (
  page: Page,
  args: Record<string, unknown>,
  mode: 'auto' | 'propose' = 'auto',
) => call(page, 'select_area', { ...NONE, ...args }, mode);

/** Changes or uses the selection as an agent does. */
export const useSelection = (
  page: Page,
  args: Record<string, unknown>,
  mode: 'auto' | 'propose' = 'auto',
) => call(page, 'selection', { ...USE, ...args }, mode);

/** What get_photo says is selected. */
export async function selectedNow(page: Page) {
  const { data } = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: null },
    'ask',
  );
  return data.area as
    | { shapes: string; feather?: number; inverted?: boolean }
    | undefined;
}

/** The line round the selection, on the photo shown. */
export const edgeOf = (page: Page) =>
  page.locator('[data-stage] [data-selection-edge]:not([inert] *)');

/**
 * Waits until the line is round what is selected now, where the photo is
 * now. While the photo is calculated both are as they were: the line is
 * there, round the picture that is still shown.
 */
export async function edgeThere(page: Page) {
  await expect(
    page.locator('[data-stage][aria-busy="true"]:not([inert] *)'),
  ).toHaveCount(0);
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there');
  // Said again at once when something else came with it.
  await page.waitForTimeout(100);
  await expect(edgeOf(page)).toHaveAttribute('data-selection-edge', 'there');
}

export type Point = [x: number, y: number];

/**
 * Where the line crosses a level or upright walk over the photo, from one
 * place to another (0–1 of the picture): each crossing's middle, and how
 * thick it is, in CSS px from the picture's top left. `beside`: how far
 * down, or across, the middle of the row of pixels walked is, 0–1.
 */
export function crossings(
  page: Page,
  walks: [from: Point, to: Point][],
): Promise<{ at: number; thick: number; beside: number }[][]> {
  return edgeOf(page).evaluate((box, walks) => {
    const shown = [...box.querySelectorAll('canvas')].find(
      (canvas) => canvas.style.opacity === '1',
    );
    if (!shown) throw new Error('No line is on the photo.');
    const copy = new OffscreenCanvas(shown.width, shown.height);
    const context = copy.getContext('2d');
    if (!context) throw new Error('no canvas');
    context.drawImage(shown, 0, 0);
    const { data, width, height } = context.getImageData(
      0,
      0,
      shown.width,
      shown.height,
    );
    const picture = box.getBoundingClientRect();
    const on = shown.getBoundingClientRect();
    return walks.map(([from, to]) => {
      const across = from[1] === to[1];
      const axis = across ? 0 : 1;
      const size = across ? picture.width : picture.height;
      const [start, end] = [from[axis] * size, to[axis] * size];
      const [before, wide] = across
        ? [picture.top - on.top, picture.height]
        : [picture.left - on.left, picture.width];
      // Its pixels to a CSS px: laid out between the screen's, it is not as wide and as high in them alike.
      const ratios = [width / on.width, height / on.height];
      const ratio = ratios[1 - axis];
      const line = Math.floor((before + from[1 - axis] * wide) * ratio);
      const beside = ((line + 0.5) / ratio - before) / wide;
      const offset = across ? picture.left - on.left : picture.top - on.top;
      const lit = (at: number) => {
        const along = Math.floor((at + offset) * ratios[axis]);
        const [x, y] = across ? [along, line] : [line, along];
        if (x < 0 || y < 0 || x >= width || y >= height) return false;
        return data[(y * width + x) * 4 + 3] > 0;
      };
      const found: { at: number; thick: number; beside: number }[] = [];
      let since: number | null = null;
      for (let at = start; at <= end; at += 1 / 8) {
        if (lit(at) && since === null) since = at;
        if (since !== null && (!lit(at) || at + 1 / 8 > end)) {
          found.push({ at: (since + at) / 2, thick: at - since, beside });
          since = null;
        }
      }
      return found;
    });
  }, walks);
}

/** The picture's size on the screen, in CSS px. */
export const shownSize = (page: Page) =>
  edgeOf(page).evaluate((box) => {
    const { width, height } = box.getBoundingClientRect();
    return { width, height };
  });

/**
 * What is selected as its mask at full size: a digest of its bytes, how
 * many pixels are all in, all out and between, the box round those in by
 * half or more, and its value at given pixels.
 */
export function maskOf(page: Page, at: Point[] = []) {
  return page.evaluate(async (at) => {
    const mask = await (
      window as unknown as {
        __photoE2E: {
          selectionMask(): Promise<{
            width: number;
            height: number;
            data: Uint8Array;
          } | null>;
        };
      }
    ).__photoE2E.selectionMask();
    if (!mask) return null;
    const { width, height, data } = mask;
    let [left, top, right, bottom] = [width, height, -1, -1];
    let [all, none, between] = [0, 0, 0];
    for (let p = 0; p < data.length; p++) {
      const value = data[p];
      if (value === 0) none++;
      else if (value === 255) all++;
      else between++;
      if (value < 128) continue;
      const x = p % width;
      const y = (p - x) / width;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
    const digest = await crypto.subtle.digest('SHA-256', data as BufferSource);
    return {
      width,
      height,
      digest: Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join(''),
      all,
      none,
      between,
      box: right < 0 ? null : [left, top, right - left + 1, bottom - top + 1],
      values: at.map(([x, y]) => data[Math.floor(y) * width + Math.floor(x)]),
    };
  }, at);
}
