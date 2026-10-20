import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import {
  call,
  exported,
  newCanvas,
  recordedVideo,
  setValues,
  start,
} from './agent';

/*
 * Sound on the video timeline, as an agent brings it (open_image with a
 * sound): it goes on the photo as an audio layer, its clip as long as it,
 * and the MP4 the timeline saves has it where its clip is. The test sound
 * is a WAV made here: silent, then a tone, then silent again.
 */

const RATE = 8000;

/** A mono 16-bit WAV of `seconds`, a 440 Hz tone between `from` and `to`; base64. */
function toneWav(seconds: number, from: number, to: number) {
  const count = Math.round(seconds * RATE);
  const bytes = Buffer.alloc(44 + count * 2);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(36 + count * 2, 4);
  bytes.write('WAVEfmt ', 8, 'latin1');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); // PCM
  bytes.writeUInt16LE(1, 22); // mono
  bytes.writeUInt32LE(RATE, 24);
  bytes.writeUInt32LE(RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'latin1');
  bytes.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    const t = i / RATE;
    const on = t >= from && t < to;
    const sample = on ? Math.sin(2 * Math.PI * 440 * t) * 0.5 : 0;
    bytes.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return bytes.toString('base64');
}

/** How loud a file's sound is over each window of seconds (RMS, 0–1). */
function loudness(page: Page, base64: string, windows: [number, number][]) {
  return page.evaluate(
    async ({ base64, windows }) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const context = new OfflineAudioContext(1, 1, 48_000);
      const sound = await context.decodeAudioData(bytes.buffer);
      const samples = sound.getChannelData(0);
      return windows.map(([from, to]) => {
        const a = Math.floor(from * sound.sampleRate);
        const b = Math.min(samples.length, Math.floor(to * sound.sampleRate));
        let sum = 0;
        for (let i = a; i < b; i++) sum += samples[i] * samples[i];
        return b > a ? Math.sqrt(sum / (b - a)) : 0;
      });
    },
    { base64, windows },
  );
}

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
