import type { Page } from '@playwright/test';

import { expect, stubMedia, test } from '../../fixtures';
import {
  call,
  exported,
  loudness,
  newCanvas,
  recordedVideo,
  setValues,
  start,
  toneWav,
} from '../agent';

/*
 * Sound on the video timeline, as an agent brings it (open_image with a
 * sound): it goes on the photo as an audio layer, its clip as long as it,
 * and the MP4 the timeline saves has it where its clip is. The test sound
 * is a WAV made here: silent, then a tone, then silent again.
 */

const timeline = (page: Page, photoId: string, args: Record<string, unknown>) =>
  call(page, 'timeline', {
    photoId,
    action: 'get',
    id: null,
    track: null,
    key: null,
    motion: null,
    transition: null,
    amount: null,
    settings: null,
    ...args,
  });

/** The video saved as an MP4, at a low frame rate to be quick. */
async function savedVideo(page: Page, photoId: string) {
  await timeline(page, photoId, {
    action: 'settings',
    settings: {
      duration: null,
      fps: '12',
      fadeColor: null,
      height: null,
      format: 'mp4',
      quality: null,
    },
  });
  const file = await exported(page, { photoId });
  expect(file.mimeType).toBe('video/mp4');
  return file;
}

test.beforeEach(({ page }) => stubMedia(page));

test('a sound plays in the video where its clip is, as loud as its volume', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await start(page);
  const photoId = await newCanvas(page, 160, 96, '#336699', 'Song');
  const placed = await call(page, 'open_image', {
    name: 'tone.wav',
    mimeType: 'audio/wav',
    data: toneWav(3, 1, 2),
    photoId,
  });
  expect(placed).toMatchObject({ photoId, stepId: expect.any(String) });
  const stepId = placed.stepId as string;
  const made = await timeline(page, photoId, {});
  expect(made.duration).toBeCloseTo(3, 2);
  expect(made.tracks).toEqual([{ id: stepId, end: 3 }]);

  const file = await savedVideo(page, photoId);
  expect(file.bytes.includes('soun')).toBe(true);
  const [before, during, after] = await loudness(page, file.base64, [
    [0.2, 0.8],
    [1.2, 1.8],
    [2.2, 2.8],
  ]);
  expect(before).toBeLessThan(0.02);
  expect(during).toBeGreaterThan(0.15);
  expect(after).toBeLessThan(0.02);

  // Its clip a second later: the tone a second later, cut at the video's end.
  await timeline(page, photoId, {
    action: 'track',
    id: stepId,
    track: {
      start: 1,
      end: null,
      fadeIn: null,
      fadeOut: null,
      fadeInColor: null,
      fadeOutColor: null,
      keys: null,
      clear: null,
      remove: null,
    },
  });
  const later = await savedVideo(page, photoId);
  const [first, second, third] = await loudness(page, later.base64, [
    [0.2, 0.8],
    [1.2, 1.8],
    [2.2, 2.8],
  ]);
  expect(first).toBeLessThan(0.02);
  expect(second).toBeLessThan(0.02);
  expect(third).toBeGreaterThan(0.15);

  // At volume 0 the video has no sound.
  await setValues(page, stepId, { volume: 0 });
  const silent = await savedVideo(page, photoId);
  expect(silent.bytes.includes('soun')).toBe(false);
});

test('a video without sound plays the sound put with it', async ({ page }) => {
  test.setTimeout(90_000);
  await start(page);
  const opened = await call(page, 'open_image', {
    name: 'clip.webm',
    mimeType: 'video/webm',
    data: await recordedVideo(page, 1),
    photoId: null,
  });
  const photoId = opened.photoId as string;
  await call(page, 'open_image', {
    name: 'tone.wav',
    mimeType: 'audio/wav',
    data: toneWav(1, 0, 1),
    photoId,
  });
  const file = await savedVideo(page, photoId);
  const [loud] = await loudness(page, file.base64, [[0.2, 0.6]]);
  expect(loud).toBeGreaterThan(0.15);
});
