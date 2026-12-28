import { heifTestFile, type KeptFile } from '@photo/engine/testing';
import type { Page, Route } from '@playwright/test';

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

/**
 * LibRaw from the CDN stood in for: whatever RAW file is opened, the camera
 * gives `values`, 16-bit RGB row by row, `width` × `height`. A file is
 * decoded as it opens and once more for its camera data; `before` is told
 * which decode it is (from 1), holds it until it is done, and fails it with
 * `'fail'`. The last one set answers.
 */
export async function standInLibRaw(
  page: Page,
  width: number,
  height: number,
  values: readonly number[],
  before: (decode: number) => Promise<'fail' | undefined> = async () =>
    undefined,
) {
  let decode = 0;
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/libraw-wasm@*/**', async (route) => {
      const fails = (await before(++decode)) === 'fail';
      await route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  if (${fails}) throw new Error('The decoder did not do it.');
  return {
    LibRaw: class {
      open() {}
      imageData() {
        const data = Uint16Array.from(${JSON.stringify(values)});
        return { width: ${width}, height: ${height}, colors: 3, bits: 16, data };
      }
    },
  };
}`,
      });
    });
}

/**
 * The HEIF decoders from the CDN stood in for (libheif-js for HEIC,
 * jSquash's libavif for AVIF, in the render worker): whatever deep file is
 * opened, the picture is `values`, RGBA row by row at `bits`, `width` ×
 * `height`, given as each library's own calls give it. `fail` makes both
 * fail to load. Returns how often each was asked for.
 */
export async function standInHeifDecoders(
  page: Page,
  picture: {
    width: number;
    height: number;
    bits: number;
    values: readonly number[];
  },
  { fail = false } = {},
) {
  const asked = { heic: 0, avif: 0 };
  const { width, height, bits, values } = picture;
  const head = `const width = ${width}, height = ${height}, bits = ${bits};
const values = Uint16Array.from(${JSON.stringify(values)});`;
  const serve = (kind: 'heic' | 'avif', body: string) => (route: Route) => {
    asked[kind]++;
    if (fail) return route.abort();
    return route.fulfill({
      contentType: 'text/javascript',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: `${head}\n${body}`,
    });
  };
  await page.context().route(
    'https://cdn.jsdelivr.net/npm/libheif-js@*/**',
    serve(
      'heic',
      `export default function create() {
  const ok = { ok: true };
  return {
    heif_error_code: { heif_error_Ok: ok },
    heif_colorspace: { heif_colorspace_RGB: 'rgb' },
    heif_chroma: { heif_chroma_interleaved_RRGGBBAA_LE: 'rrggbbaa_le' },
    heif_channel: { heif_channel_interleaved: 'interleaved' },
    heif_context_alloc: () => ({}),
    heif_context_free() {},
    heif_context_read_from_memory: () => ({ code: ok }),
    heif_js_context_get_primary_image_handle: () => ({}),
    heif_image_handle_release() {},
    heif_js_decode_image2(handle, space, chroma) {
      if (space !== 'rgb' || chroma !== 'rrggbbaa_le') return { code: 1 };
      const data = new Uint8Array(values.length * 2);
      const view = new DataView(data.buffer);
      values.forEach((v, i) => view.setUint16(i * 2, v, true));
      return {
        image: {},
        channels: [{ id: 'interleaved', width, height, stride: width * 8, bits_per_pixel: bits, data }],
      };
    },
    heif_image_release() {},
  };
}`,
    ),
  );
  await page.context().route(
    'https://cdn.jsdelivr.net/npm/@jsquash/avif@*/**',
    serve(
      'avif',
      `export default async function create() {
  return {
    decode(bytes, depth) {
      const scale = (2 ** depth - 1) / (2 ** bits - 1);
      const data = Uint16Array.from(values, (v) => Math.round(v * scale));
      return { width, height, data };
    },
  };
}`,
    ),
  );
  return asked;
}

/**
 * The AVIF encoder from the CDN stood in for (jSquash's libavif, in a file
 * worker): the file has the boxes libavif writes, its size and, for its
 * coded picture, what the encoder was given: the quality and the first
 * pixel's RGBA. `fail` makes it fail to load. Returns how often it was
 * asked for.
 */
export async function standInAvifEncoder(page: Page, { fail = false } = {}) {
  const asked = { times: 0 };
  const coded = Uint8Array.from('coded', (char) => char.charCodeAt(0));
  const file = Buffer.from(
    heifTestFile({
      codec: 'av1',
      bits: 8,
      pixi: 8,
      cicp: [2, 2, 6],
      coded: Uint8Array.from([...coded, 0, 0, 0, 0, 0]),
    }),
  );
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/@jsquash/avif@*/**', (route) => {
      asked.times++;
      if (fail) return route.abort();
      return route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `export default async function create() {
  return {
    encode(levels, width, height, { quality }) {
      const file = Uint8Array.from(${JSON.stringify([...file])});
      const view = new DataView(file.buffer);
      view.setUint32(${file.indexOf('ispe') + 8}, width);
      view.setUint32(${file.indexOf('ispe') + 12}, height);
      file.set([quality, ...levels.subarray(0, 4)], file.length - 5);
      return file;
    },
  };
}`,
      });
    });
  return asked;
}

/**
 * Pastes files as if copied from another app: the way in for files no
 * tool opens (a .cube LUT). It goes to the page, not to a screen element.
 */
export async function paste(page: Page, files: TestFile[]) {
  await page.evaluate(
    (files) => {
      const transfer = new DataTransfer();
      for (const file of files) {
        const bytes = Uint8Array.from(atob(file.data), (c) => c.charCodeAt(0));
        transfer.items.add(new File([bytes], file.name, { type: file.type }));
      }
      document.dispatchEvent(
        new ClipboardEvent('paste', { bubbles: true, clipboardData: transfer }),
      );
    },
    files.map((file) => ({
      name: file.name,
      type: file.mimeType,
      data: file.buffer.toString('base64'),
    })),
  );
}

/** Pastes a file that opens as a photo; waits for it, and gives its id. */
export const pasteFile = (page: Page, file: TestFile) =>
  newPhotoAfter(page, () => paste(page, [file]));

/**
 * Puts a stand-in for window.launchQueue on the page (before it loads):
 * the way the installed web app is handed files the system opens with it
 * ("Open with"), project files too. It delivers as Chromium does, files
 * sent before the app listens waiting for it.
 */
export async function standInLaunchQueue(page: Page) {
  await page.addInitScript(() => {
    type Consumer = (params: { files: unknown[] }) => void;
    const state: {
      consumer: Consumer | null;
      waiting: { files: unknown[] }[];
    } = { consumer: null, waiting: [] };
    // Chromium has its own (read-only) launchQueue; this one stands over it.
    Object.defineProperty(window, 'launchQueue', {
      configurable: true,
      value: {
        setConsumer(consumer: Consumer) {
          state.consumer = consumer;
          for (const params of state.waiting.splice(0)) consumer(params);
        },
      },
    });
    (window as unknown as { __launch: unknown }).__launch = (
      sent: { name: string; type: string; data: string }[],
    ) => {
      const files = sent.map(({ name, type, data }) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const file = new File([bytes], name, { type });
        return { kind: 'file', name, getFile: async () => file };
      });
      if (state.consumer) state.consumer({ files });
      else state.waiting.push({ files });
    };
  });
}

/** Hands files to the app as the system's "Open with" does (see above). */
export async function launch(page: Page, files: TestFile[]) {
  await page.evaluate(
    (files) =>
      (window as unknown as { __launch: (files: unknown[]) => void }).__launch(
        files,
      ),
    files.map((file) => ({
      name: file.name,
      type: file.mimeType,
      data: file.buffer.toString('base64'),
    })),
  );
}

/** Opens a file with the app, as the system does; its photo's id. */
export const launchFile = (page: Page, file: TestFile) =>
  newPhotoAfter(page, () => launch(page, [file]));

/** Does `act`, waits for a photo to open, and gives its id. */
async function newPhotoAfter(page: Page, act: () => Promise<void>) {
  const before = (await photos(page)).map((each) => each.photoId);
  await act();
  let added: string | undefined;
  await expect
    .poll(async () => {
      added = (await photos(page)).find(
        (each) => !before.includes(each.photoId),
      )?.photoId;
      return added;
    })
    .toBeTruthy();
  return added as string;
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
    pages: null,
    gap: null,
  });
  return data.photoId as string;
}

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
    bits,
  }: {
    photoId?: string | null;
    saveFor?: 'original' | 'instagram' | 'small';
    /** The image at this many bits a sample. */
    bits?: 8 | 16 | 32;
    format?:
      | 'svg'
      | 'pdf'
      | 'project'
      | 'psd'
      | 'gif'
      | 'apng'
      | 'mp4'
      | 'comps'
      | 'sets'
      | 'slices'
      | 'ase'
      | 'cmyk'
      | 'pdfx'
      | 'pdfx1a'
      | null;
  } = {},
): Promise<Exported> {
  const result = await callTool(
    page,
    'export',
    { photoId, saveFor, format, ...(bits ? { bits } : {}) },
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

/**
 * An MP4 played in a <video>: its length and size, and RGB at 0–1 points
 * (the middle by default) at each moment; null when this browser can't
 * play its codec.
 */
export function watchVideo(
  page: Page,
  base64: string,
  moments: number[],
  points: Point[] = [[0.5, 0.5]],
) {
  return page.evaluate(
    async ({ base64, moments, points }) => {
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
      const pixels: number[][][] = [];
      for (const at of moments) {
        // `seeked` can come before the frame there is the one drawn: its
        // own frame is waited for too (none comes for the frame shown now).
        const shown = new Promise<void>((resolve) => {
          video.requestVideoFrameCallback(() => resolve());
          setTimeout(resolve, 1000);
        });
        await new Promise<void>((resolve) => {
          video.onseeked = () => resolve();
          video.currentTime = at;
        });
        await shown;
        context.drawImage(video, 0, 0);
        pixels.push(
          points.map(([x, y]) => {
            const { data } = context.getImageData(
              Math.min(canvas.width - 1, Math.floor(canvas.width * x)),
              Math.min(canvas.height - 1, Math.floor(canvas.height * y)),
              1,
              1,
            );
            return [data[0], data[1], data[2]];
          }),
        );
      }
      return {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        pixels,
      };
    },
    { base64, moments, points },
  );
}

/** A WebM the page records from a canvas: red for half its length, then blue; base64. */
export function recordedVideo(page: Page, seconds = 1.2) {
  return page.evaluate(async (seconds) => {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('no canvas');
    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => chunks.push(event.data);
    const stopped = new Promise((resolve) => {
      recorder.onstop = resolve;
    });
    const began = performance.now();
    recorder.start();
    await new Promise<void>((resolve) => {
      const paint = () => {
        const elapsed = (performance.now() - began) / 1000;
        context.fillStyle = elapsed < seconds / 2 ? '#ff0000' : '#0000ff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        if (elapsed < seconds) requestAnimationFrame(paint);
        else resolve();
      };
      paint();
    });
    recorder.stop();
    await stopped;
    const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return btoa(text);
  }, seconds);
}

/** A TrueType font whose capitals are solid blocks 50–550 of a 600 advance. Its bytes. */
export function blockFont(): Buffer {
  const { Font, Glyph, Path } = require('opentype.js');
  const block = (code: number) => {
    const path = new Path();
    path.moveTo(50, 0);
    path.lineTo(550, 0);
    path.lineTo(550, 700);
    path.lineTo(50, 700);
    path.close();
    return new Glyph({
      name: `u${code}`,
      unicode: code,
      advanceWidth: 600,
      path,
    });
  };
  const font = new Font({
    familyName: 'Block Face',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
      new Glyph({
        name: 'space',
        unicode: 32,
        advanceWidth: 250,
        path: new Path(),
      }),
      ...Array.from({ length: 26 }, (_, i) => block(65 + i)),
    ],
  });
  return Buffer.from(font.toArrayBuffer());
}

/** The files of a stored (uncompressed) ZIP, in order. */
export function unzip(zip: Buffer): { name: string; bytes: Buffer }[] {
  const files: { name: string; bytes: Buffer }[] = [];
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const size = zip.readUInt32LE(at + 18);
    const nameLength = zip.readUInt16LE(at + 26);
    const extra = zip.readUInt16LE(at + 28);
    const name = zip.subarray(at + 30, at + 30 + nameLength).toString('utf8');
    const start = at + 30 + nameLength + extra;
    files.push({ name, bytes: zip.subarray(start, start + size) });
    at = start + size;
  }
  return files;
}

/** The pixels an inch a PNG's pHYs or a JPEG's JFIF header says. */
export function density(bytes: Buffer): number | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return bytes.toString('latin1', 6, 11) === 'JFIF\0' && bytes[13] === 1
      ? bytes.readUInt16BE(14)
      : null;
  }
  let at = 8;
  while (at + 8 <= bytes.length) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    if (type === 'pHYs') {
      return Math.round(bytes.readUInt32BE(at + 8) * 0.0254);
    }
    if (type === 'IDAT') return null;
    at += 12 + length;
  }
  return null;
}

const WAV_RATE = 8000;

/** A mono 16-bit WAV of `seconds`, a 440 Hz tone between `from` and `to`; base64. */
export function toneWav(seconds: number, from: number, to: number) {
  const count = Math.round(seconds * WAV_RATE);
  const bytes = Buffer.alloc(44 + count * 2);
  bytes.write('RIFF', 0, 'latin1');
  bytes.writeUInt32LE(36 + count * 2, 4);
  bytes.write('WAVEfmt ', 8, 'latin1');
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); // PCM
  bytes.writeUInt16LE(1, 22); // mono
  bytes.writeUInt32LE(WAV_RATE, 24);
  bytes.writeUInt32LE(WAV_RATE * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36, 'latin1');
  bytes.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++) {
    const t = i / WAV_RATE;
    const on = t >= from && t < to;
    const sample = on ? Math.sin(2 * Math.PI * 440 * t) * 0.5 : 0;
    bytes.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return bytes.toString('base64');
}

/** How loud a file's sound is over each window of seconds (RMS, 0–1). */
export function loudness(
  page: Page,
  base64: string,
  windows: [number, number][],
) {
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

/**
 * Puts model files where the editor keeps models (OPFS), as a past
 * download left them: zeros the right size, the model's id at the start
 * for the stand-in runtime. (As the
 * fixtures' own, for these items.)
 */
export async function keepModels(page: Page, files: KeptFile[]) {
  await page.addInitScript((files) => {
    const host = window as unknown as { __kept?: Promise<unknown> };
    const keep = async () => {
      for (const { path, bytes, model } of files) {
        let folder = await navigator.storage.getDirectory();
        for (const name of path.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name, { create: true });
        }
        const file = await folder.getFileHandle(path[path.length - 1], {
          create: true,
        });
        const writable = await file.createWritable();
        await writable.truncate(bytes);
        await writable.write({
          type: 'write',
          position: 0,
          data: new TextEncoder().encode(model),
        });
        await writable.close();
      }
    };
    host.__kept = Promise.all([host.__kept, keep()]);
  }, files);
}

/** Once the page has every file `keepModels` puts on the device: the large ones take a while. */
export const modelsKept = (page: Page) =>
  page.evaluate(async () => {
    await (window as unknown as { __kept?: Promise<unknown> }).__kept;
  });
