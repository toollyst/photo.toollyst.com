import { inflateSync } from 'node:zlib';
import { curveFunction } from '@photo/engine/testing';
import { deepPng } from '@photo/test-assets';
import { expect, test } from '../fixtures';
import {
  addLayer,
  exported,
  openImage,
  output,
  type Point,
  start,
} from './agent';

/*
 * What the GPU engine's 32 bits keep that 8 bits lose
 * (docs/high-bit-pipeline.md §4): a 16-bit ramp pushed hard through a
 * chain stays within 1/4096 of the same chain worked out in float64, its
 * steps no wider (G1); light pushed past white comes back when brought
 * down again (G2); a 16-bit file comes out as it went in, or dithered when
 * saved at 8 bits (G4). Each reads the saved 16-bit PNG back in Node. The 8-bit engine fails them all, so they are marked as
 * failing until the GPU engine replaces it; then the marks come off.
 */

const WIDTH = 1024;
/** One point per pixel along the middle row. */
const ROW: Point[] = Array.from({ length: WIDTH }, (_, x) => [
  (x + 0.5) / WIDTH,
  0.5,
]);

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

/** sRGB's curve both ways, odd round 0, in float64 as the engine means it. */
const linearOf = (v: number) => {
  const a = Math.abs(v);
  return (
    Math.sign(v) * (a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4)
  );
};
const encodedOf = (l: number) => {
  const a = Math.abs(l);
  return (
    Math.sign(l) * (a <= 0.0031308 ? a * 12.92 : 1.055 * a ** (1 / 2.4) - 0.055)
  );
};
/** `layer:exposure` of `stops` alone (no offset, gamma 1). */
const exposed = (stops: number) => (v: number) =>
  encodedOf(linearOf(v) * 2 ** stops);

/** Opens `level`'s ramp, adds `layers`, and reads row 0 of the saved PNG, 0–1. */
async function through(
  page: Parameters<typeof start>[0],
  level: (x: number) => number,
  layers: [string, Record<string, unknown>][],
) {
  await deepRamp(page, level);
  for (const [kind, values] of layers) await addLayer(page, kind, values);
  const png = readPng((await exported(page)).bytes);
  return Array.from({ length: WIDTH }, (_, x) => png.sample(x, 0, 1) / 65535);
}

/** The largest difference from `meant`, and the widest step of each. */
function measured(saved: number[], meant: number[]) {
  let off = 0;
  let step = 0;
  let meantStep = 0;
  for (let x = 0; x < WIDTH; x++) {
    off = Math.max(off, Math.abs(saved[x] - meant[x]));
    if (!x) continue;
    step = Math.max(step, Math.abs(saved[x] - saved[x - 1]));
    meantStep = Math.max(meantStep, Math.abs(meant[x] - meant[x - 1]));
  }
  return { off, step, meantStep };
}

const STEEP = [0, 0, 0.3, 0.12, 0.55, 0.7, 1, 1];
const STRAIGHT = [0, 0, 1, 1];
/** `layer:levels` by hand: input 20–200 of 255, gamma 1.3, output 0–255. */
const LEVELS = { auto: false, black: 20, white: 200, gamma: 1.3 };
const levelled = (v: number) =>
  Math.min(1, Math.max(0, (v * 255 - 20) / 180)) ** (1 / 1.3);

test('a 16-bit ramp through a hard chain stays as float64 has it (G1)', async ({
  page,
}) => {
  test.fail(true, 'The 8-bit engine bands; the GPU engine must not.');
  // 2048 16-bit levels, sixteen 8-bit ones, that the curve and levels
  // spread over sixty (0.36–0.59).
  const level = (x: number) => 0x6000 + 2 * x;
  const saved = await through(page, level, [
    ['layer:exposure', { exposure: -3 }],
    ['layer:exposure', { exposure: 3 }],
    [
      'layer:curve',
      {
        curve: { rgb: STEEP, red: STRAIGHT, green: STRAIGHT, blue: STRAIGHT },
      },
    ],
    ['layer:levels', LEVELS],
  ]);
  const steep = curveFunction(STEEP);
  const meant = Array.from({ length: WIDTH }, (_, x) =>
    levelled(steep(exposed(3)(exposed(-3)(level(x) / 65535)))),
  );
  const { off, step, meantStep } = measured(saved, meant);
  expect(off).toBeLessThanOrEqual(1 / 4096);
  expect(step).toBeLessThanOrEqual(1.1 * meantStep);
});

test('light pushed past white comes back when brought down (G2)', async ({
  page,
}) => {
  test.fail(
    true,
    'The 8-bit engine clips between layers; the GPU engine must not.',
  );
  // From mid gray to white, so three stops up is far past white.
  const level = (x: number) => 0x6000 + Math.round((x * 0x9fff) / (WIDTH - 1));
  const saved = await through(page, level, [
    ['layer:exposure', { exposure: 3 }],
    ['layer:exposure', { exposure: -3 }],
    ['layer:levels', { auto: false, black: 0, white: 255, gamma: 2 }],
    ['layer:levels', { auto: false, black: 0, white: 255, gamma: 0.5 }],
  ]);
  const meant = Array.from({ length: WIDTH }, (_, x) => level(x) / 65535);
  expect(measured(saved, meant).off).toBeLessThanOrEqual(1 / 4096);
});
