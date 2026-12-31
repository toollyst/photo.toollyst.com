import type { Page } from '@playwright/test';

import { expect, stubMedia, test } from '../../fixtures';
import {
  call,
  exported,
  newCanvas,
  type Point,
  photoOf,
  recordedVideo,
  start,
} from '../agent';

/*
 * Video clips on the video timeline, as an agent brings them (open_image
 * with a video): the clip opens on a canvas its size, its track as long as
 * it, its layer showing its first frame; the rendered video follows the
 * clip's own frames. The test video is recorded in the page: red, then blue.
 */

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

const red = ([r, g, b]: number[]) => r > 170 && g < 90 && b < 90;
const blue = ([r, g, b]: number[]) => r < 90 && g < 90 && b > 170;

test.beforeEach(({ page }) => stubMedia(page));

test('a video opens as a clip on the timeline, and renders its own frames', async ({
  page,
}) => {
  await start(page);
  const data = await recordedVideo(page);
  const opened = await call(page, 'open_image', {
    name: 'clip.webm',
    mimeType: 'video/webm',
    data,
    photoId: null,
  });
  expect(opened).toMatchObject({
    photoId: expect.any(String),
    stepId: expect.any(String),
  });
  const photo = await photoOf(page, opened.photoId as string, 'layers');
  expect(JSON.stringify(photo)).toContain('layer:video');
  const timeline = await call(page, 'timeline', {
    photoId: opened.photoId,
    action: 'get',
    id: null,
    track: null,
    key: null,
    motion: null,
    transition: null,
    amount: null,
    settings: null,
  });
  expect(timeline.duration as number).toBeGreaterThan(0.8);
  expect(timeline.duration as number).toBeLessThan(2);
  await call(page, 'timeline', {
    photoId: opened.photoId,
    action: 'settings',
    id: null,
    track: null,
    key: null,
    motion: null,
    transition: null,
    amount: null,
    settings: {
      duration: null,
      fps: '12',
      fadeColor: null,
      height: null,
      format: 'gif',
      quality: null,
    },
  });
  const gif = await exported(page, { photoId: opened.photoId as string });
  expect(gif.mimeType).toBe('image/gif');
  const frames = await gifFrames(page, gif.base64, [[0.5, 0.5]]);
  expect(red(frames[0].pixels[0])).toBe(true);
  expect(blue(frames[frames.length - 1].pixels[0])).toBe(true);
});

test('a video put on a photo plays after the clips before it', async ({
  page,
}) => {
  await start(page);
  const photoId = await newCanvas(page, 320, 192, '#ffffff', 'Edit');
  const data = await recordedVideo(page, 0.8);
  const ids: string[] = [];
  for (let i = 0; i < 2; i++) {
    const placed = await call(page, 'open_image', {
      name: `clip-${i}.webm`,
      mimeType: 'video/webm',
      data,
      photoId,
    });
    expect(placed.photoId).toBe(photoId);
    ids.push(placed.stepId as string);
  }
  const timeline = await call(page, 'timeline', {
    photoId,
    action: 'get',
    id: null,
    track: null,
    key: null,
    motion: null,
    transition: null,
    amount: null,
    settings: null,
  });
  const tracks = timeline.tracks as { start?: number; end: number }[];
  expect(tracks).toHaveLength(2);
  expect(tracks[1].start).toBeCloseTo(tracks[0].end, 2);
  expect(timeline.duration as number).toBeCloseTo(tracks[1].end, 2);
});

test('a clip twice as fast plays whole in half the time', async ({ page }) => {
  await start(page);
  const opened = await call(page, 'open_image', {
    name: 'clip.webm',
    mimeType: 'video/webm',
    data: await recordedVideo(page, 1.6),
    photoId: null,
  });
  const photoId = opened.photoId as string;
  const NONE = {
    photoId,
    id: null,
    track: null,
    key: null,
    motion: null,
    transition: null,
    amount: null,
    settings: null,
  };
  const before = await call(page, 'timeline', { ...NONE, action: 'get' });
  const fast = await call(page, 'timeline', {
    ...NONE,
    action: 'speed',
    id: opened.stepId,
    amount: 200,
  });
  expect(fast.duration as number).toBeCloseTo(
    (before.duration as number) / 2,
    2,
  );
  await call(page, 'timeline', {
    ...NONE,
    action: 'settings',
    settings: {
      duration: null,
      fps: '12',
      fadeColor: null,
      height: null,
      format: 'gif',
      quality: null,
    },
  });
  const gif = await exported(page, { photoId });
  const frames = await gifFrames(page, gif.base64, [[0.5, 0.5]]);
  // Red, then blue by the end: the whole clip, in half the time.
  expect(red(frames[0].pixels[0])).toBe(true);
  expect(blue(frames[frames.length - 1].pixels[0])).toBe(true);
  const ms = frames.reduce((sum, frame) => sum + frame.ms, 0);
  expect(ms).toBeCloseTo((fast.duration as number) * 1000, -2);
});
