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
  await newCanvas(page, 1080, 1350, '#f4efe6');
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
