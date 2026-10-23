import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import {
  curveFunction,
  decodePngFloat,
  decodeTiffFloat,
  encodeDeepTiff,
  encodePsd,
  type FloatPicture,
  readPsdComposite,
} from '@photo/engine/testing';
import { deepPng } from '@photo/test-assets';
import { expect, stubAgPsd, type TestFile, test } from '../fixtures';
import {
  addLayer,
  exported,
  openImage,
  output,
  type Point,
  standInLibRaw,
  start,
} from './agent';

/*
 * What the GPU engine's 32 bits keep that 8 bits lose
 * (docs/high-bit-pipeline.md §4): a 16-bit ramp pushed hard through a
 * chain stays within 1/4096 of the same chain worked out in float64, its
 * steps no wider (G1); light pushed past white comes back when brought
 * down again (G2); a 16-bit PNG, TIFF, PSD or RAW comes out with its 16
 * bits, a 16- or 32-bit TIFF holds them, and an 8-bit file is dithered,
 * not banded (G4). Saved files are read back with our own decoders, and
 * by macOS `sips` where it is. The 8-bit engine fails them all, so they
 * are marked as failing until the GPU engine replaces it; then the marks
 * come off.
 */

type Page = Parameters<typeof start>[0];

const WIDTH = 1024;
const HEIGHT = 8;

/** A gray ramp, `level(x)` (0–65535) in every column, as our float picture. */
function floatRamp(level: (x: number) => number): FloatPicture {
  const data = new Float32Array(WIDTH * HEIGHT * 4);
  for (let p = 0; p < WIDTH * HEIGHT; p++) {
    data.fill(Math.round(level(p % WIDTH)) / 65535, p * 4, p * 4 + 3);
    data[p * 4 + 3] = 1;
  }
  return { width: WIDTH, height: HEIGHT, data };
}

/** The ramp as each 16-bit file the app opens; PSD needs ag-psd stood in. */
const INPUTS: {
  name: string;
  file: (level: (x: number) => number) => Promise<TestFile>;
}[] = [
  {
    name: 'PNG',
    file: async (level) => ({
      name: 'ramp-16.png',
      mimeType: 'image/png',
      buffer: deepPng(WIDTH, HEIGHT, (x) => {
        const value = Math.round(level(x));
        return [value, value, value];
      }),
    }),
  },
  {
    name: 'TIFF',
    file: async (level) => ({
      name: 'ramp-16.tif',
      mimeType: 'image/tiff',
      buffer: Buffer.from(await encodeDeepTiff(floatRamp(level), { bits: 16 })),
    }),
  },
  {
    name: 'PSD',
    file: async (level) => ({
      name: 'ramp-16.psd',
      mimeType: 'image/vnd.adobe.photoshop',
      buffer: Buffer.from(await encodePsd(floatRamp(level), { depth: 16 })),
    }),
  },
];

/** Opens the ramp as a 16-bit file (PNG unless `as` says). */
async function deepRamp(
  page: Page,
  level: (x: number) => number,
  as = INPUTS[0],
) {
  await stubAgPsd(page);
  await start(page);
  await openImage(page, await as.file(level));
}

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

/**
 * The photo's saved file read back with our decoders: its bits a sample,
 * and the green of row `y`, sRGB-encoded 0–1 (32-bit files are linear).
 */
async function saved(page: Page) {
  const file = await exported(page);
  const bytes = new Uint8Array(file.bytes);
  const picture =
    file.mimeType === 'image/png'
      ? await decodePngFloat(bytes)
      : file.mimeType === 'image/tiff'
        ? await decodeTiffFloat(bytes)
        : file.mimeType === 'image/vnd.adobe.photoshop'
          ? readPsdComposite(bytes)
          : null;
  if (!picture) throw new Error(`Not read here: ${file.mimeType}`);
  const row = (y: number) =>
    Array.from({ length: WIDTH }, (_, x) => {
      const v = picture.data[(y * picture.width + x) * 4 + 1];
      return picture.linear ? encodedOf(v) : v;
    });
  return { file, bits: picture.bits, row };
}

/** The bits a sample macOS `sips` reads in `file`, or null away from a Mac. */
function sipsBits(
  file: { name: string; bytes: Buffer },
  testInfo: { outputPath: (name: string) => string },
) {
  if (process.platform !== 'darwin') return null;
  const path = testInfo.outputPath(file.name);
  writeFileSync(path, file.bytes);
  const told = execFileSync('sips', ['-g', 'bitsPerSample', path], {
    encoding: 'utf8',
  });
  return Number(/bitsPerSample:\s*(\d+)/.exec(told)?.[1]);
}

/** The largest difference between `row` and `meant`, all rows of the ramp. */
function worstOff(
  file: Awaited<ReturnType<typeof saved>>,
  meant: (x: number) => number,
) {
  let worst = 0;
  for (let y = 0; y < HEIGHT; y++) {
    const row = file.row(y);
    for (let x = 0; x < WIDTH; x++) {
      worst = Math.max(worst, Math.abs(row[x] - meant(x)));
    }
  }
  return worst;
}

/** Through the engine, not the opened file passed on: a stop up and down. */
async function upAndDown(page: Page) {
  await addLayer(page, 'layer:exposure', { exposure: 1 });
  await addLayer(page, 'layer:exposure', { exposure: -1 });
}

/** 1024 different 16-bit levels that 8 bits hold as four. */
const FINE = (x: number) => 0x3000 + x;

for (const input of INPUTS) {
  test(`a 16-bit ${input.name} edited saves the 16 bits it opened with (G4)`, async ({
    page,
  }, testInfo) => {
    test.fail(true, 'The 8-bit engine opens and saves 8 bits.');
    await deepRamp(page, FINE, input);
    await upAndDown(page);
    const file = await saved(page);
    expect(file.bits).toBe(16);
    expect(worstOff(file, (x) => FINE(x) / 65535)).toBeLessThanOrEqual(
      1 / 65535,
    );
    expect(sipsBits(file.file, testInfo) ?? 16).toBe(16);
  });
}

test('a 16-bit RAW develops into a 16-bit file, its fine steps kept (G4)', async ({
  page,
}) => {
  test.fail(true, 'The 8-bit engine develops to 8 bits.');
  // What the camera gives: the fine ramp, every column a different level.
  await standInLibRaw(
    page,
    WIDTH,
    HEIGHT,
    Array.from({ length: WIDTH * HEIGHT }, (_, p) => {
      const value = FINE(p % WIDTH) * 2;
      return [value, value, value];
    }).flat(),
  );
  await start(page);
  await openImage(page, {
    name: 'ramp.dng',
    mimeType: 'image/x-raw',
    buffer: Buffer.from('not really a raw'),
  });
  const file = await saved(page);
  expect(file.bits).toBe(16);
  // However it is developed, the ramp keeps many more steps than the 8-bit
  // levels it spans.
  const row = file.row(0);
  const span = Math.max(...row) - Math.min(...row);
  expect(new Set(row).size).toBeGreaterThan(4 * (span * 255 + 1));
});

/** Saved through the output layer's `depth` (P6 adds it), read back. */
const DEEP_OUTPUTS = [
  { name: '16-bit TIFF', bits: 16, within: 1 / 65535 },
  // The floats as the engine has them: only float32's own rounding.
  { name: '32-bit TIFF', bits: 32, within: 1e-6 },
] as const;

for (const out of DEEP_OUTPUTS) {
  test(`a 16-bit picture saved as a ${out.name} keeps its levels (G4)`, async ({
    page,
  }, testInfo) => {
    test.fail(true, 'The 8-bit engine saves TIFF at 8 bits.');
    await deepRamp(page, FINE);
    await upAndDown(page);
    await addLayer(page, 'layer:encode', {
      format: 'image/tiff',
      depth: out.bits,
    });
    const file = await saved(page);
    expect(file.bits).toBe(out.bits);
    expect(worstOff(file, (x) => FINE(x) / 65535)).toBeLessThanOrEqual(
      out.within,
    );
    expect(sipsBits(file.file, testInfo) ?? out.bits).toBe(out.bits);
  });
}

/** Every 8-bit file the app saves, from the output layer's settings. */
const EIGHT_BIT = [
  { name: 'JPEG', type: 'image/jpeg', values: { quality: 100 } },
  { name: 'WebP', type: 'image/webp', values: { quality: 100 } },
  { name: 'PNG', type: 'image/png', values: { depth: 8 } },
  { name: 'PNG-8', type: 'image/png', values: { png8: true } },
  { name: 'GIF', type: 'image/gif', values: {} },
] as const;

for (const eight of EIGHT_BIT) {
  test(`a 16-bit ramp saved as 8-bit ${eight.name} is dithered, not banded (G4)`, async ({
    page,
  }) => {
    test.fail(true, 'The 8-bit engine rounds; the GPU engine must dither.');
    // Eight 8-bit levels across the width: rounded, runs of 128 pixels.
    const level = (x: number) => 0x4000 + (x * 8 * 257) / WIDTH;
    await deepRamp(page, level);
    await addLayer(page, 'layer:encode', {
      format: eight.type,
      ...eight.values,
    });
    const points: Point[] = [];
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        points.push([(x + 0.5) / WIDTH, (y + 0.5) / HEIGHT]);
      }
    }
    const { mimeType, pixels } = await output(page, points);
    expect(mimeType).toBe(eight.type);
    // Averaged over 32 columns of every row, the saved levels follow the
    // ramp; rounded runs are off by up to half a level.
    const WINDOW = 32;
    let worst = 0;
    for (let from = 0; from < WIDTH; from += WINDOW) {
      let sum = 0;
      let meant = 0;
      for (let y = 0; y < HEIGHT; y++) {
        for (let x = from; x < from + WINDOW; x++) {
          sum += pixels[y * WIDTH + x][1];
          meant += level(x) / 257;
        }
      }
      worst = Math.max(worst, Math.abs(sum - meant) / (WINDOW * HEIGHT));
    }
    expect(worst).toBeLessThanOrEqual(0.2);
  });
}

/** Opens `level`'s ramp, adds `layers`, and reads row 0 of the saved file. */
async function through(
  page: Page,
  level: (x: number) => number,
  layers: [string, Record<string, unknown>][],
) {
  await deepRamp(page, level);
  for (const [kind, values] of layers) await addLayer(page, kind, values);
  return (await saved(page)).row(0);
}

/** The largest difference from `meant`, and the widest step of each. */
function measured(row: number[], meant: number[]) {
  let off = 0;
  let step = 0;
  let meantStep = 0;
  for (let x = 0; x < WIDTH; x++) {
    off = Math.max(off, Math.abs(row[x] - meant[x]));
    if (!x) continue;
    step = Math.max(step, Math.abs(row[x] - row[x - 1]));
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
  const row = await through(page, level, [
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
  const { off, step, meantStep } = measured(row, meant);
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
  const row = await through(page, level, [
    ['layer:exposure', { exposure: 3 }],
    ['layer:exposure', { exposure: -3 }],
    ['layer:levels', { auto: false, black: 0, white: 255, gamma: 2 }],
    ['layer:levels', { auto: false, black: 0, white: 255, gamma: 0.5 }],
  ]);
  const meant = Array.from({ length: WIDTH }, (_, x) => level(x) / 65535);
  expect(measured(row, meant).off).toBeLessThanOrEqual(1 / 4096);
});
