import type { Page } from '@playwright/test';

import { callTool, expect, pixelPng, type TestFile, ui } from './fixtures';

/*
 * The Add sheet, for its desktop, tablet and phone tests: opening it, what
 * its tiles show, and the photo as it is after.
 */

/** Opens it from the dock. */
export async function openAdd(page: Page) {
  const { dock } = ui(page);
  await dock.getByRole('button', { name: /^(Add|추가)$/ }).click();
  const sheet = page.getByRole('dialog', { name: /^(Add|추가)$/ });
  await expect(sheet).toBeVisible();
  return sheet;
}

export type Row = {
  stepId?: string;
  toolId?: string;
  hidden?: boolean;
  values?: Record<string, unknown>;
  contains?: Row[];
};

/** Every step of the photo as an agent reads it, groups opened. */
export async function steps(page: Page): Promise<Row[]> {
  const { data } = await callTool(
    page,
    'get_photo',
    { photoId: null, detail: 'layers' },
    'ask',
  );
  const all = (rows: Row[]): Row[] =>
    rows.flatMap((row) => [row, ...all(row.contains ?? [])]);
  const { layers, canvas } = data as { layers: Row[]; canvas?: Row[] };
  return all([...(canvas ?? []), ...layers]).filter((row) => row.toolId);
}

export const toolIds = async (page: Page) =>
  (await steps(page)).map((row) => row.toolId);

/**
 * A scene to see any effect on: strong colors, skin, a sky, a dark and a
 * bright part, edges and specks.
 */
export function scene(width = 640, height = 400, name = 'scene.png'): TestFile {
  const flat: [number, number, number][] = [
    [214, 40, 40],
    [240, 200, 40],
    [40, 160, 70],
    [30, 170, 190],
    [40, 70, 210],
    [190, 60, 180],
  ];
  const at = (x: number, y: number): [number, number, number] => {
    const [u, v] = [x / width, y / height];
    // Specks, the same every time.
    const speck = ((x * 7919 + y * 104729) % 97) / 97;
    const grain = (((x * 31 + y * 17) % 13) - 6) * 2.5;
    let color: [number, number, number];
    if (v < 0.42) color = [90 + 90 * v, 140 + 130 * v, 235];
    else if (u < 0.22) {
      // Leaves in the dark: fine detail.
      const leaf =
        ((Math.floor(x / 3) * 131 + Math.floor(y / 3) * 197) % 23) * 4;
      color = [14 + leaf * 0.4, 16 + leaf, 18 + leaf * 0.3];
    } else if (u < 0.5) color = [226, 172, 140];
    else color = flat[Math.floor(((u - 0.5) / 0.5) * flat.length)];
    // A sun, a head and a fence: round and straight edges.
    if (Math.hypot(u - 0.8, (v - 0.36) * (height / width)) < 0.06) {
      color = [255, 246, 214];
    }
    if (Math.hypot(u - 0.38, (v - 0.42) * (height / width)) < 0.09) {
      color = [96, 56, 34];
    }
    if (v > 0.6 && Math.floor(u * 24) % 4 === 0) {
      color = [color[0] * 0.5, color[1] * 0.5, color[2] * 0.5];
    }
    if (speck > 0.985) color = [250, 250, 250];
    return color.map((c) =>
      Math.max(0, Math.min(255, Math.round(c + grain))),
    ) as [number, number, number];
  };
  return { name, mimeType: 'image/png', buffer: pixelPng(width, height, at) };
}

type Watched = {
  sources: Record<string, Blob>;
  order: string[];
  change?: (jobs: unknown) => void;
};

/**
 * Hears what the window hands the render worker for the tiles' pictures:
 * the small copy each is drawn on, in order. Before the page loads.
 */
export const watchTiles = (page: Page, { breakDisplace = false } = {}) =>
  page.addInitScript((breaks) => {
    const heard: Watched = { sources: {}, order: [] };
    (window as unknown as { __tiles: Watched }).__tiles = heard;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (
      this: Worker,
      message: unknown,
      ...rest: unknown[]
    ) {
      const said = message as {
        type?: string;
        photoId?: string;
        blob?: Blob;
        steps?: {
          layers: { kind: string; props: Record<string, unknown> }[];
        }[];
      };
      if (said?.photoId?.startsWith('render:add-tile:')) {
        if (said.type === 'open' && said.blob) {
          heard.sources[said.photoId] = said.blob;
          heard.order.push(said.photoId);
        }
        if (said.type === 'run' && breaks) {
          // Displace by a photo, with no photo given: its renderer throws.
          for (const { layers } of said.steps ?? []) {
            for (const layer of layers) {
              if (layer.kind !== 'displace') continue;
              layer.props = { ...layer.props, from: 'photo', photos: [] };
            }
          }
        }
      }
      (send as (...all: unknown[]) => void).call(this, message, ...rest);
    } as typeof send;
  }, breakDisplace);

/**
 * How far a picture is from the photo's small copy, of 255, to be seen.
 * De-interlace only redraws every other line from the one by it: with all
 * it can be set to, 2.7 on this scene (docs/build/items/S-02.md).
 */
export const seen = (name: string) => (name === 'De-interlace' ? 2 : 3);

/** How many tiles' pictures the worker was asked for so far. */
export const tilesAsked = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __tiles: Watched }).__tiles.order.length,
  );

export type Shown = {
  name: string;
  /** How far the picture is from the photo's small copy, 0–255. */
  apart: number;
  /** The picture's pixels, and its box's on this screen. */
  picture: [number, number];
  box: [number, number];
};

/**
 * Scrolls through the open tab and reads every tile's picture against the
 * small copy it was drawn on; the names of the tiles that keep an icon.
 */
export async function tilePictures(page: Page, icons: readonly string[]) {
  const tiles = page.locator('[data-tiles] button');
  const count = await tiles.count();
  const shown: Shown[] = [];
  const plain: string[] = [];
  for (let i = 0; i < count; i++) {
    const tile = tiles.nth(i);
    await tile.scrollIntoViewIfNeeded();
    const [name] = (await tile.innerText()).trim().split('\n');
    if (await tile.getAttribute('aria-disabled')) {
      plain.push(name);
      continue;
    }
    if (icons.includes(name)) {
      expect(await tile.locator('img').count(), name).toBe(0);
      plain.push(name);
      continue;
    }
    await expect(tile.locator('img'), name).toBeVisible({ timeout: 15_000 });
    const read = await tile.locator('img').evaluate(async (img) => {
      const picture = img as HTMLImageElement;
      await picture.decode();
      const { sources } = (window as unknown as { __tiles: Watched }).__tiles;
      const pixels = async (from: ImageBitmapSource) => {
        const bitmap = await createImageBitmap(from);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext(
          '2d',
        ) as OffscreenCanvasRenderingContext2D;
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height);
      };
      const now = await pixels(picture);
      const before = await pixels(Object.values(sources).at(-1) as Blob);
      let sum = 0;
      const same = now.width === before.width && now.height === before.height;
      if (same) {
        for (let p = 0; p < now.data.length; p += 4) {
          for (let c = 0; c < 3; c++) {
            // Over the same gray, so what became clear counts.
            const on = (data: Uint8ClampedArray) => {
              const alpha = data[p + 3] / 255;
              return data[p + c] * alpha + 128 * (1 - alpha);
            };
            sum += Math.abs(on(now.data) - on(before.data));
          }
        }
      }
      const { width, height } = getComputedStyle(picture);
      return {
        apart: same ? sum / ((now.data.length / 4) * 3) : -1,
        picture: [picture.naturalWidth, picture.naturalHeight],
        box: [
          Number.parseFloat(width) * devicePixelRatio,
          Number.parseFloat(height) * devicePixelRatio,
        ],
      };
    });
    shown.push({ name, ...read } as Shown);
  }
  return { shown, plain };
}
