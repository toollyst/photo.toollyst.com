import type { Page } from '@playwright/test';

import { addLayer, call, newCanvas, start } from '../engine/agent';
import { expect, ui } from '../fixtures';

/*
 * The timeline and the frames under the photo (docs/build/items/N-11.md),
 * for the desktop's, the tablet's, the phone's tests and the bench.
 */

export const panel = (page: Page) => page.locator('[data-motion-panel]');
export const clips = (page: Page) => panel(page).locator('[data-clip]');
export const marks = (page: Page) => panel(page).locator('[data-key-mark]');
export const frames = (page: Page) => panel(page).locator('[data-frame]');
export const poseBox = (page: Page) => page.locator('[data-pose-box]');
export const playhead = (page: Page) =>
  panel(page).getByRole('slider', { name: 'Moment shown' });

export const openMotion = async (page: Page) => {
  await ui(page)
    .topBar.getByRole('button', { name: /^Timeline/ })
    .click();
  await expect(panel(page)).toBeVisible();
};

const COLORS = ['#e4572e', '#17bebb', '#ffc914', '#2e282a', '#76b041'];

/** A post of 1080 × 1350 with `count` shapes down it, their ids from the bottom one up. */
export async function withPost(page: Page, count = 3) {
  await start(page);
  await newCanvas(page, 1080, 1350, '#f4efe6', 'Post');
  const ids: string[] = [];
  for (let i = 0; i < count; i++) {
    const { layerId, stepId } = await addLayer(page, 'layer:shape', {
      shape: i % 2 ? 'ellipse' : 'rect',
      fill: COLORS[i % COLORS.length],
      strokeWidth: 0,
      placement: {
        x: 0.1 + (0.5 * (i % 3)) / 2,
        y: 0.08 + (0.7 * i) / count,
        width: 0.3,
        height: 0.16,
        rotation: 0,
      },
    });
    ids.push(String(layerId ?? stepId));
  }
  await expect(ui(page).stage).toBeVisible();
  return ids;
}

type Track = {
  id: string;
  start?: number;
  end?: number;
  fadeIn?: number;
  fadeOut?: number;
  keys?: Record<string, { t: number; value: number; ease?: string }[]>;
};

/** The timeline as an agent reads it. */
export async function timelineNow(page: Page) {
  const { tracks, duration, fps } = await call(page, 'timeline', {
    photoId: null,
    action: 'get',
    id: null,
    track: null,
    key: null,
    motion: null,
    moves: null,
    transition: null,
    amount: null,
    settings: null,
  });
  return {
    tracks: tracks as Track[],
    duration: duration as number | undefined,
    fps: fps as number | undefined,
  };
}

/** One layer's track. */
export const trackNow = async (page: Page, id: string) =>
  (await timelineNow(page)).tracks.find((track) => track.id === id);

/** Goes to a moment by the ruler's keys. */
export async function goTo(page: Page, seconds: number, fps = 30) {
  await playhead(page).focus();
  await page.keyboard.press('Home');
  const all = Math.round(seconds * fps);
  for (let i = 0; i < Math.floor(all / 10); i++) {
    await page.keyboard.press('Shift+ArrowRight');
  }
  for (let i = 0; i < all % 10; i++) await page.keyboard.press('ArrowRight');
}

/** The color shown at a place of the stage, 0–1 of the photo: of the moment over it. */
export const colorAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const canvas = document.querySelector<HTMLCanvasElement>(
        'canvas[data-moment]',
      );
      const context = canvas?.getContext('2d');
      if (!canvas || !context) return null;
      const { data } = context.getImageData(
        Math.floor(x * canvas.width),
        Math.floor(y * canvas.height),
        1,
        1,
      );
      return [...data].slice(0, 3);
    },
    [x, y],
  );

/** Drags from one place to another as a hand does. */
export async function dragBy(
  page: Page,
  from: { x: number; y: number },
  by: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.mouse.up();
}

export async function middleOf(target: ReturnType<Page['locator']>) {
  const box = await target.boundingBox();
  if (!box) throw new Error('It is not there.');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, ...{ box } };
}

/** What Export saves as `format`, by its sheet. */
export async function savedAs(page: Page, format: RegExp) {
  await ui(page).topBar.getByRole('button', { name: 'Export' }).click();
  const sheet = page.getByRole('dialog', { name: 'Export' });
  await expect(sheet.getByRole('radio', { name: format })).toBeChecked();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    sheet.getByRole('button', { name: 'Save…' }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) {
    chunks.push(chunk as Buffer);
  }
  return { name: download.suggestedFilename(), file: Buffer.concat(chunks) };
}

/** A GIF's frames as they are shown: how long (ms), and the color at each place, 0–1. */
export const readGif = (page: Page, file: Buffer, places: number[][]) =>
  page.evaluate(
    async ({ base64, places }) => {
      const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const decoder = new ImageDecoder({ data, type: 'image/gif' });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
      const frames: { ms: number; colors: number[][] }[] = [];
      for (let frameIndex = 0; frameIndex < count; frameIndex++) {
        const { image } = await decoder.decode({ frameIndex });
        const { displayWidth: width, displayHeight: height } = image;
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(image, 0, 0);
        frames.push({
          ms: (image.duration ?? 0) / 1000,
          colors: places.map(([x, y]) => [
            ...context
              .getImageData(Math.floor(x * width), Math.floor(y * height), 1, 1)
              .data.slice(0, 3),
          ]),
        });
        image.close();
      }
      return frames;
    },
    { base64: file.toString('base64'), places },
  );
