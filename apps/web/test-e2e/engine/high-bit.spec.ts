import { inflateSync } from 'node:zlib';
import { deepPng } from '@photo/test-assets';
import { expect, test } from '../fixtures';
import {
  addLayer,
  exported,
  newCanvas,
  openImage,
  output,
  type Point,
  start,
} from './agent';

/*
 * What the GPU engine's 32 bits keep that 8 bits lose
 * (docs/high-bit-pipeline.md §4): a smooth ramp pushed hard stays smooth
 * (G1), and light pushed past white comes back when brought down again
 * (G2), and a 16-bit file comes out as it went in, or dithered when saved
 * at 8 bits (G4). The 8-bit engine fails them all, so they are marked as
 * failing until the GPU engine replaces it; then the marks come off.
 */

const WIDTH = 1024;
/** One point per pixel along the middle row. */
const ROW: Point[] = Array.from({ length: WIDTH }, (_, x) => [
  (x + 0.5) / WIDTH,
  0.5,
]);

/** A canvas with a left-to-right ramp between two grays. */
async function ramp(
  page: Parameters<typeof start>[0],
  from: string,
  to: string,
) {
  await start(page);
  await newCanvas(page, WIDTH, 64, '#000000');
  await addLayer(page, 'layer:gradient', {
    from,
    to,
    reach: 100,
    mix: 'source-over',
  });
}

const greens = async (page: Parameters<typeof start>[0]) =>
  (await output(page, ROW)).pixels.map((pixel) => pixel[1]);

test('a dark ramp pushed three stops brighter stays smooth (G1)', async ({
  page,
}) => {
  test.fail(true, 'The 8-bit engine bands; the GPU engine must not.');
  await ramp(page, '#000000', '#1c1c1c');
  await addLayer(page, 'layer:exposure', { exposure: 3 });
  const row = await greens(page);
  // It is a ramp still: from black to well above it.
  expect(row[0]).toBeLessThan(8);
  expect(row[WIDTH - 1]).toBeGreaterThan(60);
  // No step between neighbours wider than two levels: 8 bits make ~8.
  let widest = 0;
  for (let x = 1; x < WIDTH; x++) {
    widest = Math.max(widest, Math.abs(row[x] - row[x - 1]));
  }
  expect(widest).toBeLessThanOrEqual(2);
});

test('light pushed past white comes back when brought down (G2)', async ({
  page,
}) => {
  test.fail(
    true,
    'The 8-bit engine clips between layers; the GPU engine must not.',
  );
  await ramp(page, '#606060', '#ffffff');
  const before = await greens(page);
  await addLayer(page, 'layer:exposure', { exposure: 2 });
  await addLayer(page, 'layer:exposure', { exposure: -2 });
  const after = await greens(page);
  let worst = 0;
  for (let x = 0; x < WIDTH; x++) {
    worst = Math.max(worst, Math.abs(after[x] - before[x]));
  }
  // Within a level or two of where it was: 8 bits leave the light half gray.
  expect(worst).toBeLessThanOrEqual(2);
});

/** A PNG read back in Node, each sample at 0–65535 whatever its depth. */
function readPng(bytes: Buffer) {
  const parts: Buffer[] = [];
  let width = 0;
  let height = 0;
  let depth = 0;
  let type = 0;
  for (let at = 8; at < bytes.length; ) {
    const length = bytes.readUInt32BE(at);
    const kind = bytes.toString('ascii', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (kind === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8];
      type = data[9];
    }
    if (kind === 'IDAT') parts.push(data);
    at += 12 + length;
  }
  const channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!channels) throw new Error(`PNG colour type ${type} not read here`);
  const step = (channels * depth) / 8;
  const stride = width * step;
  const raw = inflateSync(Buffer.concat(parts));
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const value = raw[y * (stride + 1) + 1 + i];
      const left = i >= step ? rows[y * stride + i - step] : 0;
      const up = y ? rows[(y - 1) * stride + i] : 0;
      const corner = y && i >= step ? rows[(y - 1) * stride + i - step] : 0;
      const guess = left + up - corner;
      const near =
        Math.abs(guess - left) <= Math.abs(guess - up) &&
        Math.abs(guess - left) <= Math.abs(guess - corner)
          ? left
          : Math.abs(guess - up) <= Math.abs(guess - corner)
            ? up
            : corner;
      const add = [0, left, up, (left + up) >> 1, near][filter];
      rows[y * stride + i] = (value + add) & 255;
    }
  }
  const sample = (x: number, y: number, channel: number) => {
    const at = y * stride + x * step + (channel * depth) / 8;
    return depth === 16 ? rows.readUInt16BE(at) : rows[at] * 257;
  };
  return { width, height, depth, sample };
}

const RAMP_HEIGHT = 8;

/** Opens a 16-bit gray ramp: `level(x)` (0–65535) in every column. */
async function deepRamp(
  page: Parameters<typeof start>[0],
  level: (x: number) => number,
) {
  await start(page);
  await openImage(page, {
    name: 'ramp-16.png',
    mimeType: 'image/png',
    buffer: deepPng(WIDTH, RAMP_HEIGHT, (x) => {
      const value = Math.round(level(x));
      return [value, value, value];
    }),
  });
}

test('a 16-bit PNG edited saves the 16 bits it opened with (G4)', async ({
  page,
}) => {
  test.fail(true, 'The 8-bit engine opens and saves 8 bits.');
  // 1024 different 16-bit levels that 8 bits hold as four.
  const level = (x: number) => 0x3000 + x;
  await deepRamp(page, level);
  // Through the engine, not the opened file passed on untouched: a stop up
  // and back down leaves the picture as it was.
  await addLayer(page, 'layer:exposure', { exposure: 1 });
  await addLayer(page, 'layer:exposure', { exposure: -1 });
  const png = readPng((await exported(page)).bytes);
  expect(png.depth).toBe(16);
  let worst = 0;
  for (let y = 0; y < RAMP_HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      worst = Math.max(worst, Math.abs(png.sample(x, y, 1) - level(x)));
    }
  }
  expect(worst).toBeLessThanOrEqual(1);
});

test('a 16-bit ramp saved at 8 bits is dithered, not banded (G4)', async ({
  page,
}) => {
  test.fail(true, 'The 8-bit engine rounds; the GPU engine must dither.');
  // Eight 8-bit levels across the width: rounded, runs of 128 pixels.
  const level = (x: number) => 0x4000 + (x * 8 * 257) / WIDTH;
  await deepRamp(page, level);
  await addLayer(page, 'layer:encode', {
    format: 'image/jpeg',
    quality: 100,
  });
  const points: Point[] = [];
  for (let y = 0; y < RAMP_HEIGHT; y++) {
    for (const [x] of ROW) points.push([x, (y + 0.5) / RAMP_HEIGHT]);
  }
  const { mimeType, pixels } = await output(page, points);
  expect(mimeType).toBe('image/jpeg');
  // Averaged over 32 columns of every row, the saved levels follow the
  // ramp; rounded runs are off by up to half a level.
  const WINDOW = 32;
  let worst = 0;
  for (let from = 0; from < WIDTH; from += WINDOW) {
    let saved = 0;
    let meant = 0;
    for (let y = 0; y < RAMP_HEIGHT; y++) {
      for (let x = from; x < from + WINDOW; x++) {
        saved += pixels[y * WIDTH + x][1];
        meant += level(x) / 257;
      }
    }
    worst = Math.max(worst, Math.abs(saved - meant) / (WINDOW * RAMP_HEIGHT));
  }
  expect(worst).toBeLessThanOrEqual(0.2);
});
