import type { Page } from '@playwright/test';

import { callTool, expect, test } from '../fixtures';
import { newCanvas, start } from './agent';

/*
 * Lightroom's Slideshow to a file: open photos made into slides by the
 * engine and played into an MP4 by the browser's own encoder, read back
 * by a <video>; or a PDF a page a slide.
 */

type Made = {
  name: string;
  mimeType: string;
  base64: string;
  slides: number;
  seconds: number;
};

async function slideshow(
  page: Page,
  photoIds: string[],
  settings: Record<string, unknown>,
  template: string | null = 'Crop to fill',
): Promise<Made> {
  const result = await callTool(
    page,
    'slideshow_photos',
    { photoIds, template, settings, save: null },
    'ask',
  );
  if (result.isError)
    throw new Error(`slideshow_photos failed: ${result.text}`);
  const [file] = result.content as unknown as {
    resource?: { blob: string };
  }[];
  const about = JSON.parse(result.text) as Omit<Made, 'base64'>;
  return { ...about, base64: file.resource?.blob ?? '' };
}

/** The video's length and size, and the middle pixel at each moment; null when this browser can't play its codec. */
function watch(page: Page, base64: string, moments: number[]) {
  return page.evaluate(
    async ({ base64, moments }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const blob = new Blob([bytes], { type: 'video/mp4' });
      const video = document.createElement('video');
      video.muted = true;
      video.src = URL.createObjectURL(blob);
      const ready = await new Promise<boolean>((resolve) => {
        video.onloadeddata = () => resolve(true);
        video.onerror = () => resolve(false);
      });
      if (!ready) return null;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;
      const pixels: number[][] = [];
      for (const at of moments) {
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
          video.currentTime = at;
        });
        context.drawImage(video, 0, 0);
        const { data } = context.getImageData(
          canvas.width >> 1,
          canvas.height >> 1,
          1,
          1,
        );
        pixels.push([data[0], data[1], data[2]]);
      }
      return {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        pixels,
      };
    },
    { base64, moments },
  );
}

const red = ([r, g, b]: number[]) => r > 190 && g < 70 && b < 70;
const blue = ([r, g, b]: number[]) => r < 70 && g < 70 && b > 190;

test('plays the photos into an MP4 video, a slide each, fading one into the next', async ({
  page,
}) => {
  await start(page);
  const first = await newCanvas(page, 320, 180, '#ff0000', 'First');
  const second = await newCanvas(page, 320, 180, '#0000ff', 'Second');
  const made = await slideshow(page, [first, second], {
    size: { width: 320, height: 180 },
    slide: 1,
    fade: 0.5,
    fps: 10,
  });
  expect(made).toMatchObject({
    name: 'Slideshow.mp4',
    mimeType: 'video/mp4',
    slides: 2,
    seconds: 2.5,
  });
  const bytes = Buffer.from(made.base64, 'base64');
  expect(bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
  const watched = await watch(page, made.base64, [0.3, 1.25, 2.2]);
  // Playwright's browser may make H.264 it can't play back: then the file
  // is only read as boxes.
  if (!watched) {
    expect(bytes.includes(Buffer.from('avc1'))).toBe(true);
    return;
  }
  expect(watched.width).toBe(320);
  expect(watched.height).toBe(180);
  expect(watched.duration).toBeCloseTo(2.5, 1);
  const [still, fading, next] = watched.pixels;
  expect(red(still)).toBe(true);
  // Half way through the fade: some of each.
  expect(fading[0]).toBeGreaterThan(60);
  expect(fading[2]).toBeGreaterThan(60);
  expect(blue(next)).toBe(true);
});

test('makes a PDF a page a slide, with a title slide first', async ({
  page,
}) => {
  await start(page);
  const first = await newCanvas(page, 320, 180, '#ff0000', 'First');
  const second = await newCanvas(page, 320, 180, '#0000ff', 'Second');
  const made = await slideshow(page, [first, second], {
    size: { width: 320, height: 180 },
    format: 'pdf',
    intro: { text: 'Our trip', color: '#202020', textColor: '#ffffff' },
  });
  expect(made).toMatchObject({
    name: 'Slideshow.pdf',
    mimeType: 'application/pdf',
    slides: 3,
  });
  const pdf = Buffer.from(made.base64, 'base64').toString('latin1');
  expect(pdf.startsWith('%PDF-')).toBe(true);
  expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(3);
  // 320 × 180 pixels at 96 an inch: 240 × 135 points.
  expect(pdf).toContain('/MediaBox [0 0 240 135]');
});
