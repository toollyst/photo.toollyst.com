import type { Page } from '@playwright/test';

import { callTool, expect, pixelPng, type TestFile, ui } from '../fixtures';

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

/** Opens the sheet and adds the first result for `typed`, by the keys. */
export async function addByTyping(page: Page, typed: string) {
  const sheet = await openAdd(page);
  await page.keyboard.type(typed);
  await page.keyboard.press('Enter');
  await expect(sheet).toBeHidden();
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

/** The scene as a camera's 24 MP JPEG, made large by the page. */
export async function largeScene(page: Page): Promise<TestFile> {
  const base64 = await page.evaluate(
    async (small) => {
      const image = await createImageBitmap(await (await fetch(small)).blob());
      const canvas = new OffscreenCanvas(6000, 4000);
      canvas.getContext('2d')?.drawImage(image, 0, 0, 6000, 4000);
      const blob = await canvas.convertToBlob({ type: 'image/jpeg' });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    },
    `data:image/png;base64,${scene(1500, 1000).buffer.toString('base64')}`,
  );
  return {
    name: 'large.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(base64, 'base64'),
  };
}

/**
 * The filters whose tile keeps an icon: they mend what this photo has not
 * (De-interlace, NTSC colors), or change a tile's photo by hardly a pixel
 * at any of their settings (docs/build/items/S-17.md).
 */
export const FILTER_ICONS = ['Glass', 'Wind', 'De-interlace', 'NTSC colors'];

/** How far a picture is from the photo's small copy, of 255, to be seen. */
export const SEEN = 3;

/** The same of a thing drawn on the photo (a tree, a frame), where it is drawn. */
export const DRAWN = 30;

/**
 * How much a picture's light varies (its standard deviation, of 255), at the
 * least: less is one flat color, which shows nothing however far from the
 * photo it is.
 */
export const VARIED = 5;

/** How many tiles' pictures the worker was asked for so far. */
export const tilesAsked = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __tiles: Watched }).__tiles.order.length,
  );

export type Shown = {
  name: string;
  /** How far the picture is from the photo's small copy, 0–255. */
  apart: number;
  /** As far, over the fiftieth of it that is farthest: what a thing drawn on it shows by. */
  most: number;
  /** How much its light varies: the standard deviation, 0–255. */
  varied: number;
  /** Its bytes, told apart: two tiles that show the same have the same. */
  print: string;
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
      const far: number[] = [];
      const same = now.width === before.width && now.height === before.height;
      if (same) {
        for (let p = 0; p < now.data.length; p += 4) {
          const was = sum;
          for (let c = 0; c < 3; c++) {
            // Over the same gray, so what became clear counts.
            const on = (data: Uint8ClampedArray) => {
              const alpha = data[p + 3] / 255;
              return data[p + c] * alpha + 128 * (1 - alpha);
            };
            sum += Math.abs(on(now.data) - on(before.data));
          }
          far.push((sum - was) / 3);
        }
      }
      far.sort((a, b) => b - a);
      const top = far.slice(0, Math.ceil(far.length / 50));
      const light: number[] = [];
      for (let p = 0; p < now.data.length; p += 4) {
        const [r, g, b, a] = now.data.subarray(p, p + 4);
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        light.push(128 + ((luma - 128) * a) / 255);
      }
      const mean = light.reduce((all, one) => all + one, 0) / light.length;
      const varied = Math.sqrt(
        light.reduce((all, one) => all + (one - mean) ** 2, 0) / light.length,
      );
      const { width, height } = getComputedStyle(picture);
      const digest = await crypto.subtle.digest('SHA-256', now.data);
      const print = [...new Uint8Array(digest, 0, 8)].join('.');
      return {
        varied,
        print,
        apart: same ? sum / ((now.data.length / 4) * 3) : -1,
        most: top.reduce((all, one) => all + one, 0) / (top.length || 1),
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
