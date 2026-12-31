import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  call,
  exported,
  newCanvas,
  type Point,
  start,
  watchVideo,
} from '../agent';

/*
 * Photoshop's video timeline, as an agent sets it (the timeline tool): a
 * red square keyed to cross the picture, its clip starting late, the view
 * fading in from black; saved as a GIF (read back frame by frame) and an
 * MP4 (played back where the browser can).
 */

const NONE = {
  photoId: null,
  id: null,
  track: null,
  key: null,
  motion: null,
  transition: null,
  amount: null,
  settings: null,
};

const timeline = (page: Page, args: Record<string, unknown>) =>
  call(page, 'timeline', { ...NONE, ...args });

const track = (fields: Record<string, unknown>) => ({
  start: null,
  end: null,
  fadeIn: null,
  fadeOut: null,
  fadeInColor: null,
  fadeOutColor: null,
  keys: null,
  clear: null,
  remove: null,
  ...fields,
});

/** A GIF's frames: each its length (ms) and RGB at `points`. */
function gifFrames(page: Page, base64: string, points: Point[]) {
  return page.evaluate(
    async ({ base64, points }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const decoder = new ImageDecoder({ data: bytes, type: 'image/gif' });
      await decoder.tracks.ready;
      const count = decoder.tracks.selectedTrack?.frameCount ?? 0;
      const frames: { ms: number; pixels: number[][] }[] = [];
      for (let index = 0; index < count; index++) {
        const { image } = await decoder.decode({ frameIndex: index });
        const canvas = new OffscreenCanvas(
          image.displayWidth,
          image.displayHeight,
        );
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no canvas');
        context.drawImage(image, 0, 0);
        frames.push({
          ms: (image.duration ?? 0) / 1000,
          pixels: points.map(([x, y]) => [
            ...context
              .getImageData(
                Math.floor(canvas.width * x),
                Math.floor(canvas.height * y),
                1,
                1,
              )
              .data.slice(0, 3),
          ]),
        });
        image.close();
      }
      return frames;
    },
    { base64, points },
  );
}

/** The frame showing at `ms` (still frames are one, shown longer). */
function frameAt<F extends { ms: number }>(frames: F[], ms: number): F {
  let end = 0;
  for (const frame of frames) {
    end += frame.ms;
    if (ms < end) return frame;
  }
  return frames[frames.length - 1];
}

const red = ([r, g, b]: number[]) => r > 180 && g < 90 && b < 90;
const white = ([r, g, b]: number[]) => r > 200 && g > 200 && b > 200;
const black = ([r, g, b]: number[]) => r < 40 && g < 40 && b < 40;

const LEFT: Point = [0.1, 0.5];
const RIGHT: Point = [0.9, 0.5];

/** A white canvas with a red square at its left, keyed to cross it in a second. */
async function crossing(page: Page) {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff', 'Crossing');
  const { stepId } = await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    strokeWidth: 0,
    placement: { x: 0, y: 0.25, width: 0.2, height: 0.5, rotation: 0 },
  });
  await timeline(page, {
    action: 'track',
    id: stepId,
    track: track({
      keys: {
        x: [
          { t: 0, value: 0, ease: null },
          { t: 1, value: 0.8, ease: null },
        ],
        y: null,
        scale: null,
        rotation: null,
        opacity: null,
      },
    }),
  });
  await timeline(page, {
    action: 'settings',
    settings: {
      duration: 1,
      fps: '12',
      fadeColor: null,
      height: null,
      format: 'gif',
      quality: null,
    },
  });
  return stepId as string;
}

test('a keyed layer crosses the picture, frame by frame, as a GIF', async ({
  page,
}) => {
  const stepId = await crossing(page);
  const gif = await exported(page);
  expect(gif).toMatchObject({
    name: expect.stringMatching(/^Crossing.*\.gif$/),
    mimeType: 'image/gif',
  });
  const frames = await gifFrames(page, gif.base64, [LEFT, RIGHT]);
  expect(frames).toHaveLength(12);
  expect(frames.reduce((sum, frame) => sum + frame.ms, 0)).toBeCloseTo(
    1000,
    -1,
  );
  const [first] = frames;
  const last = frames[frames.length - 1];
  expect(red(first.pixels[0])).toBe(true);
  expect(white(first.pixels[1])).toBe(true);
  expect(white(last.pixels[0])).toBe(true);
  expect(red(last.pixels[1])).toBe(true);

  // Its clip starts half way, and the view fades in from black.
  await timeline(page, {
    action: 'track',
    id: stepId,
    track: track({ start: 0.5 }),
  });
  await timeline(page, {
    action: 'track',
    id: 'view',
    track: track({ fadeIn: 0.25 }),
  });
  const later = await gifFrames(page, (await exported(page)).base64, [
    LEFT,
    RIGHT,
  ]);
  expect(black(later[0].pixels[0])).toBe(true);
  // Faded in, before the clip: only the white canvas.
  expect(white(frameAt(later, 400).pixels[0])).toBe(true);
  expect(red(later[later.length - 1].pixels[1])).toBe(true);
});

test('the same video as an MP4', async ({ page }) => {
  await crossing(page);
  const video = await exported(page, { format: 'mp4' });
  expect(video).toMatchObject({
    name: expect.stringMatching(/^Crossing.*\.mp4$/),
    mimeType: 'video/mp4',
  });
  expect(video.bytes.subarray(4, 8).toString('latin1')).toBe('ftyp');
  const watched = await watchVideo(
    page,
    video.base64,
    [0.05, 0.95],
    [LEFT, RIGHT],
  );
  // Playwright's browser may make H.264 it can't play back: then the file
  // is only read as boxes.
  if (!watched) {
    expect(video.bytes.includes(Buffer.from('avc1'))).toBe(true);
    return;
  }
  expect(watched).toMatchObject({ width: 200, height: 100 });
  expect(watched.duration).toBeCloseTo(1, 1);
  const [[startLeft, startRight], [endLeft, endRight]] = watched.pixels;
  expect(red(startLeft)).toBe(true);
  expect(white(startRight)).toBe(true);
  expect(white(endLeft)).toBe(true);
  expect(red(endRight)).toBe(true);
});

test('a cross fade mixes two clips; a fade with black ends in black', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff', 'Cut');
  const whole = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };
  const ids: string[] = [];
  for (const fill of ['#ff0000', '#0000ff']) {
    const added = await addLayer(page, 'layer:shape', {
      shape: 'rect',
      fill,
      strokeWidth: 0,
      placement: whole,
    });
    ids.push(added.stepId as string);
  }
  const [first, second] = ids;
  await timeline(page, {
    action: 'track',
    id: first,
    track: track({ end: 1 }),
  });
  await timeline(page, {
    action: 'track',
    id: second,
    track: track({ start: 1, end: 2 }),
  });
  await timeline(page, {
    action: 'settings',
    settings: {
      duration: 2,
      fps: '12',
      fadeColor: null,
      height: null,
      format: 'gif',
      quality: null,
    },
  });
  for (const transition of [
    { kind: 'cross-fade', at: 'start' },
    { kind: 'fade-black', at: 'end' },
  ]) {
    await timeline(page, {
      action: 'transition',
      id: second,
      transition: { ...transition, seconds: 0.5, color: null },
    });
  }
  const gif = await exported(page);
  const frames = await gifFrames(page, gif.base64, [[0.5, 0.5]]);
  const at = (ms: number) => frameAt(frames, ms).pixels[0];
  const blue = ([r, g, b]: number[]) => r < 90 && g < 90 && b > 180;
  expect(red(at(500))).toBe(true);
  // Halfway through the cross fade, half of each.
  const [r, g, b] = at(1000);
  expect(r).toBeGreaterThan(80);
  expect(b).toBeGreaterThan(80);
  expect(g).toBeLessThan(60);
  expect(blue(at(1300))).toBe(true);
  // Fading with black, not to the white canvas under it.
  const last = at(1950);
  expect(last[0] + last[1] + last[2]).toBeLessThan(80);
});
