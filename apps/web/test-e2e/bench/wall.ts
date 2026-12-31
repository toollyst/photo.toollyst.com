import type { Page } from '@playwright/test';
import { openWithPicker, settle } from '../fixtures';
import type { XY } from '../selection/area-draw';
import { idle } from './followed';

/** Black dots all over a grained wall, `every` pixels apart. */
export const EVERY = 400;

export async function openWall(page: Page, [width, height]: XY) {
  await page.goto('/');
  const base64 = await page.evaluate(
    async ([width, height, every]) => {
      const canvas = new OffscreenCanvas(width, height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      const light = context.createLinearGradient(0, 0, width, height);
      light.addColorStop(0, 'rgb(120 130 150)');
      light.addColorStop(1, 'rgb(190 180 160)');
      context.fillStyle = light;
      context.fillRect(0, 0, width, height);
      const grain = new OffscreenCanvas(256, 256);
      const dots = grain.getContext('2d') as OffscreenCanvasRenderingContext2D;
      const image = dots.createImageData(256, 256);
      let seed = 7;
      for (let i = 0; i < image.data.length; i += 4) {
        seed = (seed * 16807) % 2147483647;
        const value = (seed % 2) * 255;
        image.data.set([value, value, value, 12], i);
      }
      dots.putImageData(image, 0, 0);
      context.fillStyle = context.createPattern(
        grain,
        'repeat',
      ) as CanvasPattern;
      context.fillRect(0, 0, width, height);
      context.fillStyle = '#000';
      for (let y = every / 2; y < height; y += every) {
        for (let x = every / 2; x < width; x += every) {
          context.beginPath();
          context.arc(x, y, 14, 0, 7);
          context.fill();
        }
      }
      const blob = await canvas.convertToBlob({
        type: 'image/jpeg',
        quality: 0.9,
      });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 32768) {
        text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      }
      return btoa(text);
    },
    [width, height, EVERY] as const,
  );
  await openWithPicker(page, [
    {
      name: 'wall.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.from(base64, 'base64'),
    },
  ]);
  await idle(page, 120_000);
  await settle(page);
}
