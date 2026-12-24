import { decodeTiffFloat } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { pixelPng, type TestFile } from '../fixtures';
import { exported } from './agent';

/*
 * Light in tests: a photo's own, past white too, read from a 32-bit file
 * of it, and JPEGs made of numbers known beforehand.
 */

export const encoded = (l: number) =>
  l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
export const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

/** A picture's linear light, RGBA row by row. */
export type LightPicture = {
  width: number;
  height: number;
  data: ArrayLike<number>;
};

/** The photo's light, from a 32-bit TIFF of it. */
export async function lightPictureOf(
  page: Page,
  photoId: string,
): Promise<LightPicture> {
  const { bytes } = await exported(page, { photoId, bits: 32 });
  const {
    width,
    height,
    data,
    linear: already,
  } = await decodeTiffFloat(new Uint8Array(bytes));
  return { width, height, data: already ? data : data.map(linear) };
}

export const pixelAt = (
  { width, data }: LightPicture,
  x: number,
  y: number,
): number[] => [0, 1, 2].map((c) => data[(y * width + x) * 4 + c]);

/**
 * The most of these numbers, a whole picture's too: spread into `Math.max`,
 * that many arguments are past the stack on a Mac.
 */
export const top = (light: ArrayLike<number>) => {
  let most = -Infinity;
  for (let i = 0; i < light.length; i++) most = Math.max(most, light[i]);
  return most;
};

/** A JPEG (4:4:4, quality 100) of `level`s, 0–255 a channel, as its bytes. */
export async function jpegBytes(
  page: Page,
  width: number,
  height: number,
  level: (x: number, y: number) => [number, number, number],
): Promise<Uint8Array> {
  const png = pixelPng(width, height, level);
  const data = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 });
    return Array.from(new Uint8Array(await blob.arrayBuffer()));
  }, png.toString('base64'));
  return Uint8Array.from(data);
}

export const jpegFile = (name: string, bytes: Uint8Array): TestFile => ({
  name,
  mimeType: 'image/jpeg',
  buffer: Buffer.from(bytes),
});
