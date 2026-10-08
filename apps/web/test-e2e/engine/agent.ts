import type { Page } from '@playwright/test';

import { callTool, expect, type TestFile } from '../fixtures';

/*
 * The engine as an agent drives it: every edit through the window's
 * Director (MCP tools), every check on what the tools give back (the
 * exported file, decoded here, or what get_photo reads). Nothing here
 * touches a screen element, so these tests hold whatever the screens
 * become; the page only has to load.
 */

type Mode = 'ask' | 'propose' | 'auto';
type Args = Record<string, unknown>;
export type Point = [number, number];
export type Color = number[];

/** Opens the app (the workspace by default) and waits for its Director. */
export async function start(page: Page, path = '/') {
  await page.goto(path);
  await page.waitForFunction(() => '__photoE2E' in window);
}

/** Calls a tool and fails the test, with the tool's own words, if it errs. */
export async function call(
  page: Page,
  name: string,
  args: Args = {},
  mode: Mode = 'auto',
) {
  const result = await callTool(page, name, args, mode);
  if (result.isError) throw new Error(`${name} failed: ${result.text}`);
  return result.data;
}

/** Calls a tool that is expected to refuse; its words. */
export async function refused(
  page: Page,
  name: string,
  args: Args = {},
  mode: Mode = 'auto',
) {
  const result = await callTool(page, name, args, mode);
  expect(result.isError, `${name} should have failed`).toBe(true);
  return result.text;
}

/** Opens a picture as a new photo, as dropping the file does; its id. */
export async function openImage(page: Page, file: TestFile) {
  const data = await call(page, 'open_image', {
    name: file.name,
    mimeType: file.mimeType,
    data: file.buffer.toString('base64'),
    photoId: null,
  });
  return data.photoId as string;
}

/** A blank canvas; its id. */
export async function newCanvas(
  page: Page,
  width: number,
  height: number,
  background = '#ffffff',
  name: string | null = null,
) {
  const data = await call(page, 'new_canvas', {
    width,
    height,
    background,
    name,
  });
  return data.photoId as string;
}

/** Adds a tool of the catalogue; what changed, with its stepId. */
export const addTool = (
  page: Page,
  toolId: string,
  values: Args | null = null,
  photoId: string | null = null,
) => call(page, 'add_tool', { photoId, toolId, values });

/** Adds an element (layer:<kind>); its stepId and layerId. */
export const addLayer = (
  page: Page,
  toolId: string,
  values: Args | null = null,
  layerId: string | null = null,
  photoId: string | null = null,
) => call(page, 'add_layer', { photoId, toolId, values, layerId });

/** Sets a step's (or a layer's own) values. */
export const setValues = (
  page: Page,
  stepId: string,
  values: Args | null,
  props: Args | null = null,
  photoId: string | null = null,
) => call(page, 'set_values', { photoId, stepId, values, props });

/** Takes back (or does again) the last change to a photo. */
export const undo = (page: Page, photoId: string | null = null, redo = false) =>
  call(page, 'undo', { photoId, redo });

/** What get_photo reads: a line per step, `layers` with values, or one id. */
export const photoOf = (
  page: Page,
  photoId: string | null = null,
  detail: string | null = null,
) => call(page, 'get_photo', { photoId, detail }, 'ask');

/** The open photos, in order. */
export const photos = async (page: Page) =>
  (await call(page, 'list_photos', {}, 'ask')).photos as {
    photoId: string;
    name: string;
    width: number;
    height: number;
    steps: number;
  }[];

/** A finished file, as Download saves it. */
export type Exported = {
  name: string;
  mimeType: string;
  /** Its bytes. */
  bytes: Buffer;
  /** Its bytes, base64. */
  base64: string;
};

/** The finished file of a photo, as export hands it to an agent. */
export async function exported(
  page: Page,
  {
    photoId = null,
    saveFor = 'original',
    format = null,
  }: {
    photoId?: string | null;
    saveFor?: 'original' | 'instagram' | 'small';
    format?: 'svg' | 'pdf' | 'project' | 'psd' | null;
  } = {},
): Promise<Exported> {
  const result = await callTool(
    page,
    'export',
    { photoId, saveFor, format },
    'ask',
  );
  if (result.isError) throw new Error(`export failed: ${result.text}`);
  const [file] = result.content as unknown as {
    resource?: { mimeType: string; blob: string };
  }[];
  const about = JSON.parse(result.text) as { name: string; mimeType: string };
  const base64 = file.resource?.blob ?? '';
  return {
    name: about.name,
    mimeType: about.mimeType,
    bytes: Buffer.from(base64, 'base64'),
    base64,
  };
}

/** A decoded picture: its size and RGBA at 0–1 points of it. */
export type Picture = { width: number; height: number; pixels: Color[] };

/** Decodes a picture (any type the browser draws, SVG too) in the page. */
export function decode(
  page: Page,
  file: Pick<Exported, 'base64' | 'mimeType'>,
  points: Point[] = [],
): Promise<Picture> {
  return page.evaluate(
    async ({ data, type, points }) => {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type });
      let source: CanvasImageSource;
      let width: number;
      let height: number;
      if (type === 'image/svg+xml') {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.src = url;
        await image.decode();
        URL.revokeObjectURL(url);
        source = image;
        width = image.naturalWidth;
        height = image.naturalHeight;
      } else {
        const bitmap = await createImageBitmap(blob);
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
      }
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(source, 0, 0);
      return {
        width,
        height,
        pixels: points.map(([x, y]) => [
          ...context.getImageData(
            Math.min(width - 1, Math.floor(width * x)),
            Math.min(height - 1, Math.floor(height * y)),
            1,
            1,
          ).data,
        ]),
      };
    },
    { data: file.base64, type: file.mimeType, points },
  );
}

/** The finished image of a photo: its type, size and RGBA at 0–1 points. */
export async function output(
  page: Page,
  points: Point[] = [],
  photoId: string | null = null,
) {
  const file = await exported(page, { photoId });
  return { ...file, ...(await decode(page, file, points)) };
}

/** RGB of the finished image at 0–1 points. */
export async function colorsAt(
  page: Page,
  points: Point[],
  photoId: string | null = null,
) {
  const { pixels } = await output(page, points, photoId);
  return pixels.map((pixel) => pixel.slice(0, 3));
}

/** Whether two colors are within `tolerance` on every channel. */
export const near = (a: Color, b: readonly number[], tolerance = 3) =>
  b.every((value, i) => Math.abs(a[i] - value) <= tolerance);

/** Every value of a JSON tree, as text, to look for a word in it. */
export const textOf = (value: unknown) => JSON.stringify(value);

/** A PNG's width and height, from its header. */
export const pngSize = (bytes: Buffer) => ({
  width: bytes.readUInt32BE(16),
  height: bytes.readUInt32BE(20),
});

/** A box on the picture, in 0–1 units, unturned. */
export const box = (x: number, y: number, width: number, height: number) => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});
