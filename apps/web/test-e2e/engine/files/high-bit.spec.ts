import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import {
  chromaAt,
  curveFunction,
  decodeExr,
  decodePngFloat,
  decodeTiffFloat,
  encodeDeepTiff,
  encodeExr,
  encodePsd,
  type FloatPicture,
  hclOf,
  hueColor,
  readPsdComposite,
  readPsdLayers,
  rgbOfHcl,
} from '@photo/engine/testing';
import { deepPng, pixelPng } from '@photo/test-assets';
import {
  callTool,
  expect,
  stubAgPsd,
  type TestFile,
  test,
} from '../../fixtures';
import {
  addLayer,
  call,
  type Exported,
  exported,
  newCanvas,
  openImage,
  output,
  type Point,
  standInLibRaw,
  start,
} from '../agent';

/*
 * What the GPU engine's 32 bits keep that 8 bits lose
 * (docs/high-bit-pipeline.md §4): a 16-bit ramp pushed hard through a
 * chain stays within 1/4096 of the same chain worked out in float64, its
 * steps no wider (G1); light pushed past white comes back when brought
 * down again (G2); a 16-bit PNG, TIFF, PSD, OpenEXR or RAW comes out with
 * its 16 bits, a 16- or 32-bit TIFF or OpenEXR holds them, and an 8-bit
 * file is dithered,
 * not banded (G4). Saved files are read back with our own decoders, and
 * by macOS `sips` where it is. The 8-bit engine failed them all; the GPU
 * engine (P7) runs them.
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
  /** How far from the ramp the saved levels may be: the file's own rounding. */
  within?: number;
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
      buffer: Buffer.from(
        await (await encodePsd(floatRamp(level), { depth: 16 })).arrayBuffer(),
      ),
    }),
  },
  {
    name: 'OpenEXR',
    file: async (level) => ({
      name: 'ramp-16.exr',
      mimeType: 'image/x-exr',
      buffer: Buffer.from(
        await encodeExr(floatRamp(level), { pixelType: 'half' }),
      ),
    }),
    // Half floats of linear light: 11 bits, about 3 of 65535 here.
    within: 4 / 65535,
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
 * and its rows, sRGB-encoded 0–1 (32-bit files are linear).
 */
async function saved(page: Page, bits?: 8 | 16 | 32) {
  return readBack(await exported(page, { bits }));
}

/** A file read back as `saved` reads the photo's. */
async function readBack(file: Pick<Exported, 'name' | 'mimeType' | 'bytes'>) {
  const bytes = new Uint8Array(file.bytes);
  const picture =
    file.mimeType === 'image/png'
      ? await decodePngFloat(bytes)
      : file.mimeType === 'image/tiff'
        ? await decodeTiffFloat(bytes)
        : file.mimeType === 'image/x-exr'
          ? await decodeExr(bytes)
          : file.mimeType === 'image/vnd.adobe.photoshop'
            ? readPsdComposite(bytes)
            : null;
  if (!picture) throw new Error(`Not read here: ${file.mimeType}`);
  const at = (y: number, x: number, c: number) => {
    const v = picture.data[(y * picture.width + x) * 4 + c];
    return picture.linear ? encodedOf(v) : v;
  };
  /** Row `y`'s green, or each of `channels` at every pixel. */
  function row(y: number): number[];
  function row(y: number, channels: number[]): number[][];
  function row(y: number, channels?: number[]) {
    return Array.from({ length: WIDTH }, (_, x) =>
      channels ? channels.map((c) => at(y, x, c)) : at(y, x, 1),
    );
  }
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
    await deepRamp(page, FINE, input);
    await upAndDown(page);
    const file = await saved(page);
    expect(file.bits).toBe(16);
    expect(worstOff(file, (x) => FINE(x) / 65535)).toBeLessThanOrEqual(
      input.within ?? 1 / 65535,
    );
    expect(sipsBits(file.file, testInfo) ?? 16).toBe(16);
  });
}

test('a 16-bit RAW develops into a 16-bit file, its fine steps kept (G4)', async ({
  page,
}) => {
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

/** Saved through the output layer's `depth` (P6), read back. */
const DEEP_OUTPUTS = [
  { name: '16-bit PNG', type: 'image/png', bits: 16, within: 1 / 65535 },
  { name: '16-bit TIFF', type: 'image/tiff', bits: 16, within: 1 / 65535 },
  // The floats as the engine has them: only float32's own rounding.
  { name: '32-bit TIFF', type: 'image/tiff', bits: 32, within: 1e-6 },
  // Half floats of linear light: 11 bits, about 3 of 65535 here.
  { name: '16-bit OpenEXR', type: 'image/x-exr', bits: 16, within: 4 / 65535 },
  { name: '32-bit OpenEXR', type: 'image/x-exr', bits: 32, within: 1e-6 },
] as const;

for (const out of DEEP_OUTPUTS) {
  test(`a 16-bit picture saved as a ${out.name} keeps its levels (G4)`, async ({
    page,
  }, testInfo) => {
    await deepRamp(page, FINE);
    await upAndDown(page);
    await addLayer(page, 'layer:encode', {
      format: out.type,
      depth: out.bits,
    });
    const file = await saved(page);
    expect(file.file.mimeType).toBe(out.type);
    expect(file.bits).toBe(out.bits);
    expect(worstOff(file, (x) => FINE(x) / 65535)).toBeLessThanOrEqual(
      out.within,
    );
    expect(sipsBits(file.file, testInfo) ?? out.bits).toBe(out.bits);
  });
}

/** Every 8-bit level across, four columns each: an 8-bit PNG's. */
const EIGHT_LEVELS = (x: number) => Math.floor((x * 256) / WIDTH);

/** Opens the 8-bit ramp. Its output layer still makes the file anew. */
async function eightBitRamp(page: Page) {
  await start(page);
  await openImage(page, {
    name: 'ramp-8.png',
    mimeType: 'image/png',
    buffer: pixelPng(WIDTH, HEIGHT, (x) => {
      const level = EIGHT_LEVELS(x);
      return [level, level, level];
    }),
  });
}

/**
 * Every saved sample is the 8-bit level it was: b × 257 of 65535 at 16
 * bits, the float at 32, up to float32's rounding as our decoders read it
 * (or `within`: half floats keep 11 bits of linear light).
 */
const expectLevels = (file: Awaited<ReturnType<typeof saved>>, within = 1e-6) =>
  expect(worstOff(file, (x) => EIGHT_LEVELS(x) / 255)).toBeLessThanOrEqual(
    within,
  );

/** How near half floats hold an 8-bit level: within 1/4096 up to white. */
const HALF = 1 / 4096;

// P6: the files are what the output layer asks for, holding the 8-bit
// engine's levels now and the 32-bit engine's at P7 (the marks above).
const AT_DEPTH: {
  name: string;
  type: string;
  bits: 8 | 16 | 32;
  depth: 'auto' | 8 | 16 | 32;
  levels?: number;
}[] = [
  ...DEEP_OUTPUTS.map((out) => ({
    ...out,
    depth: out.bits,
    levels: out.type === 'image/x-exr' && out.bits === 16 ? HALF : undefined,
  })),
  { name: 'TIFF at Auto', type: 'image/tiff', bits: 8, depth: 'auto' },
  { name: 'PNG at Auto', type: 'image/png', bits: 8, depth: 'auto' },
  { name: '8-bit TIFF', type: 'image/tiff', bits: 8, depth: 8 },
  // OpenEXR holds half floats at the least.
  {
    name: 'OpenEXR at Auto',
    type: 'image/x-exr',
    bits: 16,
    depth: 'auto',
    levels: HALF,
  },
  {
    name: 'OpenEXR asked for 8 bits',
    type: 'image/x-exr',
    bits: 16,
    depth: 8,
    levels: HALF,
  },
];

for (const out of AT_DEPTH) {
  test(`an 8-bit picture saved as a ${out.name} holds its levels at ${out.bits} bits (P6)`, async ({
    page,
  }, testInfo) => {
    await eightBitRamp(page);
    await addLayer(page, 'layer:encode', {
      format: out.type,
      depth: out.depth,
    });
    const file = await saved(page);
    expect(file.file.mimeType).toBe(out.type);
    expect(file.bits).toBe(out.bits);
    expectLevels(file, out.levels);
    expect(sipsBits(file.file, testInfo) ?? out.bits).toBe(out.bits);
  });
}

/** Files deeper than 8 bits the app could not open before P2. */
const DEEP_OPENED: {
  name: string;
  file: (picture: FloatPicture) => Promise<Uint8Array>;
  mimeType: string;
  ext: string;
  /**
   * Half floats hold the levels within 1/4096, not on them: the 8-bit
   * file dithers them (G4), so the floats are saved and read instead.
   */
  half?: true;
}[] = [
  {
    name: '32-bit float TIFF',
    file: (picture) => encodeDeepTiff(picture, { bits: 32 }),
    mimeType: 'image/tiff',
    ext: 'tif',
  },
  {
    name: 'half-float OpenEXR',
    file: (picture) => encodeExr(picture, { pixelType: 'half' }),
    mimeType: 'image/x-exr',
    ext: 'exr',
    half: true,
  },
  {
    name: 'float OpenEXR',
    file: (picture) => encodeExr(picture, { pixelType: 'float' }),
    mimeType: 'image/x-exr',
    ext: 'exr',
  },
];

for (const opened of DEEP_OPENED) {
  test(`a ${opened.name} opens, read at its depth into the working space (P2)`, async ({
    page,
  }) => {
    await start(page);
    await openImage(page, {
      name: `ramp.${opened.ext}`,
      mimeType: opened.mimeType,
      buffer: Buffer.from(
        await opened.file(floatRamp((x) => EIGHT_LEVELS(x) * 257)),
      ),
    });
    if (opened.half) {
      // The floats as read, saved as floats: the levels within half's 11 bits.
      await addLayer(page, 'layer:encode', {
        format: 'image/tiff',
        depth: 32,
      });
      const file = await saved(page);
      expect(file.bits).toBe(32);
      expectLevels(file, HALF);
      return;
    }
    // The floats are the very 8-bit levels the file was made of (within
    // the dither's 2⁻¹² of a level), so an 8-bit PNG holds them exactly.
    await addLayer(page, 'layer:encode', { format: 'image/png', depth: 8 });
    const file = await saved(page);
    expect(file.bits).toBe(8);
    expectLevels(file);
  });
}

test('a PNG asked for 32 bits is 16, the most it holds (P6)', async ({
  page,
}) => {
  await eightBitRamp(page);
  await addLayer(page, 'layer:encode', { format: 'image/png', depth: 32 });
  const file = await saved(page);
  expect(file.file.mimeType).toBe('image/png');
  expect(file.bits).toBe(16);
  expectLevels(file);
});

test('a JPEG asked for 16 bits is 8 and says so (P6)', async ({ page }) => {
  await eightBitRamp(page);
  await addLayer(page, 'layer:encode', { format: 'image/jpeg', depth: 16 });
  const result = await callTool(
    page,
    'export',
    { photoId: null, saveFor: 'original', format: null },
    'ask',
  );
  expect(result.isError, result.text).toBeFalsy();
  expect(result.text).toContain(
    'JPEG holds at most 8 bits a sample, so the output is 8-bit.',
  );
});

test('export at 8, 16 or 32 bits: in its format when that holds them, else TIFF (P6)', async ({
  page,
}) => {
  await eightBitRamp(page);
  // No output layer: saved as the PNG it came from.
  for (const [bits, type] of [
    [16, 'image/png'],
    [32, 'image/tiff'],
    [8, 'image/png'],
  ] as const) {
    const file = await saved(page, bits);
    expect(file.file.mimeType).toBe(type);
    expect(file.bits).toBe(bits);
    expectLevels(file);
  }
  // A photo saving a JPEG: made again from its layers, not from the JPEG.
  await addLayer(page, 'layer:encode', { format: 'image/jpeg', quality: 40 });
  const deep = await saved(page, 16);
  expect(deep.file.mimeType).toBe('image/tiff');
  expect(deep.bits).toBe(16);
  expectLevels(deep);
  // What Download saves is still the JPEG.
  expect((await exported(page)).mimeType).toBe('image/jpeg');
});

/** export_photos' settings: every one the preset's but `given`. */
const exportSettings = (given: Record<string, unknown>) => ({
  ...Object.fromEntries(
    [
      'format',
      'quality',
      'limitKB',
      'fit',
      'width',
      'height',
      'long',
      'short',
      'megapixels',
      'percent',
      'unit',
      'enlarge',
      'ppi',
      'colorSpace',
      'bits',
      'sharpen',
      'sharpenAmount',
      'metadata',
      'watermark',
      'noWatermark',
      'names',
      'start',
    ].map((name) => [name, null]),
  ),
  ...given,
});

test('Lightroom’s Export at 16 or 32 bits holds every level, in another color space too (P6)', async ({
  page,
}) => {
  await eightBitRamp(page);
  for (const [format, bits, colorSpace] of [
    ['png', 16, null],
    ['tiff', 16, null],
    ['tiff', 32, null],
    // A profile put in no longer writes the TIFF again at 8 bits.
    ['tiff', 16, 'display-p3'],
  ] as const) {
    const result = await callTool(
      page,
      'export_photos',
      {
        photoIds: null,
        preset: null,
        settings: exportSettings({ format, bits, colorSpace }),
        save: null,
      },
      'ask',
    );
    expect(result.isError, result.text).toBeFalsy();
    const [file] = result.content as unknown as {
      resource: { mimeType: string; blob: string };
    }[];
    const back = await readBack({
      name: `ramp.${format}`,
      mimeType: file.resource.mimeType,
      bytes: Buffer.from(file.resource.blob, 'base64'),
    });
    expect(back.bits).toBe(bits);
    // Display P3 has sRGB's curve and a gray ramp the same numbers in it.
    expect(worstOff(back, (x) => EIGHT_LEVELS(x) / 255)).toBeLessThanOrEqual(
      colorSpace ? 2 / 255 : 1e-6,
    );
  }
});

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

type Rgb = [number, number, number];

/**
 * A colored 16-bit ramp: red, green and blue climbing or falling at
 * different slopes, so every column is a different color of middling
 * saturation.
 */
const COLORED = (x: number): Rgb => [
  0x6000 + 2 * x,
  0x4800 + 3 * x,
  0x8000 - 3 * x,
];

/** Opens `color`'s 16-bit ramp, adds `layers`, and reads row 0 of the saved file, 0–1. */
async function through(
  page: Page,
  color: (x: number) => Rgb,
  layers: [string, Record<string, unknown>][],
) {
  await start(page);
  await openImage(page, {
    name: 'ramp-16.png',
    mimeType: 'image/png',
    buffer: deepPng(WIDTH, HEIGHT, color),
  });
  for (const [kind, values] of layers) await addLayer(page, kind, values);
  const file = await saved(page);
  const row = file.row(0, [0, 1, 2]);
  return Array.from({ length: WIDTH }, (_, x) => row[x] as Rgb);
}

/** The largest difference from `meant`, and the widest step of each, over the three channels. */
function measured(row: Rgb[], meant: Rgb[]) {
  let off = 0;
  let step = 0;
  let meantStep = 0;
  for (let x = 0; x < WIDTH; x++) {
    for (let c = 0; c < 3; c++) {
      off = Math.max(off, Math.abs(row[x][c] - meant[x][c]));
      if (!x) continue;
      step = Math.max(step, Math.abs(row[x][c] - row[x - 1][c]));
      meantStep = Math.max(meantStep, Math.abs(meant[x][c] - meant[x - 1][c]));
    }
  }
  return { off, step, meantStep };
}

const perChannel =
  (f: (v: number) => number) =>
  ([r, g, b]: Rgb): Rgb => [f(r), f(g), f(b)];

/**
 * `layer:hue` shifting: the engine's own float math (`layers/hue/color.ts`,
 * the shader's), which keeps a saturation pushed past HSL's 1.
 */
const hued =
  (turn: number, saturation: number) =>
  (color: Rgb): Rgb =>
    hueColor(color, {
      mode: 'shift',
      shift: turn,
      saturation,
      color: 0,
      strength: 0,
      lightness: 0,
    }) as Rgb;

/**
 * `layer:color-balance` midtones only (`weights_of`), keeping each pixel's
 * lightness as its default does, with the engine's HSL (`WGSL_HSL`): chroma
 * past HSL's room kept as it is.
 */
const balanced =
  (shift: Rgb) =>
  (c: Rgb): Rgb => {
    const l = (Math.max(...c) + Math.min(...c)) / 2;
    const a = 0.25;
    const b = 0.333;
    const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
    const w =
      clamp01((l - b) / a + 0.5) * clamp01((l + b - 1) / -a + 0.5) * 0.7;
    const out = c.map((v, i) =>
      Math.min(Math.max(v, 1), Math.max(Math.min(v, 0), v + shift[i] * w)),
    ) as Rgb;
    const [h, d, now] = hclOf(out[0], out[1], out[2]);
    return rgbOfHcl(h, chromaAt(d, now, l, 1), l) as Rgb;
  };

/** `layer:gradient-map` between two colors, by Photoshop's gray. */
const mapped =
  (from: Rgb, to: Rgb) =>
  ([r, g, b]: Rgb): Rgb => {
    const gray = Math.min(1, Math.max(0, 0.299 * r + 0.587 * g + 0.114 * b));
    return from.map((v, i) => (v + (to[i] - v) * gray) / 255) as Rgb;
  };

const STEEP = [0, 0, 0.3, 0.12, 0.55, 0.7, 1, 1];
const STRAIGHT = [0, 0, 1, 1];
const curved = (rgb: number[]) => ({
  curve: { rgb, red: STRAIGHT, green: STRAIGHT, blue: STRAIGHT },
});
/**
 * `layer:levels` by hand: input 20–200 of 255, gamma 1.3, output 0–255;
 * nothing clipped past the input points (`levelCurve`, RT-127).
 */
const LEVELS = { auto: false, black: 20, white: 200, gamma: 1.3 };
const levelled = (v: number) => {
  const t = (v * 255 - 20) / 180;
  return t > 1 ? 1 + (t - 1) / 1.3 : Math.sign(t) * Math.abs(t) ** (1 / 1.3);
};

/** An affine color mix: trilinear lookup gives it exactly, so float64 knows the answer. */
const LUT_MIX = ([r, g, b]: Rgb): Rgb => [
  0.8 * r + 0.15 * g + 0.05,
  0.1 * r + 0.85 * g + 0.03,
  0.05 * g + 0.9 * b + 0.02,
];

/**
 * `LUT_MIX` looked up in a .cube: the color held to the table's domain
 * (0–1) first, as the Cube LUT spec reads one and the engine does (the
 * chain's color balance leaves a little green below 0).
 */
const LOOKED = (color: Rgb): Rgb =>
  LUT_MIX(color.map((v) => Math.min(1, Math.max(0, v))) as Rgb);

/** `LUT_MIX` as a 33³ .cube, finer than the 17³ the 8-bit engine resamples to. */
function cubeOf(mix: (color: Rgb) => Rgb, size = 33) {
  const lines = [`LUT_3D_SIZE ${size}`];
  for (let b = 0; b < size; b++) {
    for (let g = 0; g < size; g++) {
      for (let r = 0; r < size; r++) {
        const out = mix([r / (size - 1), g / (size - 1), b / (size - 1)]);
        lines.push(out.map((v) => v.toFixed(7)).join(' '));
      }
    }
  }
  return lines.join('\n');
}

test('a colored 16-bit ramp through a hard chain stays as float64 has it (G1)', async ({
  page,
}) => {
  // Every layer G1 names: exposure down and up, a steep curve, levels, hue
  // and saturation, color balance, a 33³ LUT (its float32 asset, RT-97),
  // then a gradient map.
  const row = await through(page, COLORED, [
    ['layer:exposure', { exposure: -3 }],
    ['layer:exposure', { exposure: 3 }],
    ['layer:curve', curved(STEEP)],
    ['layer:levels', LEVELS],
    ['layer:hue', { mode: 'shift', shift: 30, saturation: 20, lightness: 0 }],
    ['layer:color-balance', { midtonesRed: 30, midtonesBlue: -20 }],
    ['layer:lut', { lut: { name: 'Mix', cube: cubeOf(LUT_MIX) } }],
    ['layer:gradient-map', { from: '#202060', to: '#f0c040' }],
  ]);
  const steep = curveFunction(STEEP);
  const chain = [
    perChannel(exposed(-3)),
    perChannel(exposed(3)),
    perChannel(steep),
    perChannel(levelled),
    hued(30, 20),
    balanced([0.3, 0, -0.2]),
    LOOKED,
    mapped([0x20, 0x20, 0x60], [0xf0, 0xc0, 0x40]),
  ];
  const meant = Array.from({ length: WIDTH }, (_, x) =>
    chain.reduce(
      (color, step) => step(color),
      COLORED(x).map((v) => v / 65535) as Rgb,
    ),
  );
  const { off, step, meantStep } = measured(row, meant);
  expect(off).toBeLessThanOrEqual(1 / 4096);
  expect(step).toBeLessThanOrEqual(1.1 * meantStep);
});

test('a 33³ LUT on its own changes the picture as its table says (RT-93)', async ({
  page,
}) => {
  // The chain above is expected to fail in the 8-bit engine, so a LUT that
  // passed the picture through would hide in it: here the LUT alone, held
  // in either engine. Its mix is affine, which trilinear lookup gives
  // exactly at any grid; the 8-bit engine rounds what goes in, its table
  // and what comes out, under two levels in all.
  const row = await through(page, COLORED, [
    ['layer:lut', { lut: { name: 'Mix', cube: cubeOf(LUT_MIX) } }],
  ]);
  const given = Array.from(
    { length: WIDTH },
    (_, x) => COLORED(x).map((v) => v / 65535) as Rgb,
  );
  expect(measured(row, given.map(LUT_MIX)).off).toBeLessThanOrEqual(2 / 255);
  // And it did change it: the mix moves green 0.026 here.
  expect(measured(row, given).off).toBeGreaterThan(0.02);
});

test('light, curves, levels and saturation pushed up come back down (G2)', async ({
  page,
}) => {
  // Bright, so three stops up is far past white (1.56–2.09), and every
  // layer between the two exposures works on light past white (RT-138):
  // before, they ran after the exposures had brought it back into 0–1.
  const bright = (x: number): Rgb => [
    0xa000 + 0x18 * x,
    0x9000 + 0x1c * x,
    0xb000 + 0x10 * x,
  ];
  const row = await through(page, bright, [
    ['layer:exposure', { exposure: 3 }],
    // Straight curves, so the second undoes the first exactly; past white
    // each carries on along its line.
    ['layer:curve', curved([0, 0.2, 1, 1])],
    ['layer:curve', curved([0.2, 0, 1, 1])],
    // Past white each goes on along its line at white (slopes 1/2 and 2).
    ['layer:levels', { auto: false, black: 0, white: 255, gamma: 2 }],
    ['layer:levels', { auto: false, black: 0, white: 255, gamma: 0.5 }],
    // A white point brought down, then the output white: up and down.
    ['layer:levels', { auto: false, black: 0, white: 200, gamma: 1 }],
    [
      'layer:levels',
      { auto: false, black: 0, white: 255, gamma: 1, outputWhite: 200 },
    ],
    ['layer:hue', { mode: 'shift', shift: 0, saturation: 25, lightness: 0 }],
    ['layer:hue', { mode: 'shift', shift: 0, saturation: -20, lightness: 0 }],
    ['layer:exposure', { exposure: -3 }],
  ]);
  const meant = Array.from(
    { length: WIDTH },
    (_, x) => bright(x).map((v) => v / 65535) as Rgb,
  );
  expect(measured(row, meant).off).toBeLessThanOrEqual(1 / 4096);
});

// P6: the layered Photoshop file at 16 and 32 bits (Export › PSD, an
// agent's psd), its depth what the agent asks or the output layer's;
// holding the 8-bit engine's levels now and the 32-bit engine's at P7.
const PSD_DEPTHS = [
  { name: 'asked for 16 bits', bits: 16, asked: 16 },
  { name: 'asked for 32 bits', bits: 32, asked: 32 },
  { name: 'at the output layer’s 16 bits', bits: 16, depth: 16 },
  { name: 'at Auto', bits: 8, depth: 'auto' },
] as const;

for (const out of PSD_DEPTHS) {
  test(`an 8-bit picture saved as a layered Photoshop file ${out.name} holds its levels at ${out.bits} bits (P6)`, async ({
    page,
  }) => {
    await stubAgPsd(page);
    await eightBitRamp(page);
    await addLayer(page, 'layer:fill', { color: '#336699', opacity: 50 });
    if ('depth' in out) {
      await addLayer(page, 'layer:encode', {
        format: 'image/png',
        depth: out.depth,
      });
    }
    const file = await exported(page, {
      format: 'psd',
      ...('asked' in out ? { bits: out.asked } : {}),
    });
    expect(file.mimeType).toBe('image/vnd.adobe.photoshop');
    // The document drawn together, at that depth.
    expect((await readBack(file)).bits).toBe(out.bits);
    // Its layers at that depth: the photo's own levels under the fill.
    const layers = await readPsdLayers(new Uint8Array(file.bytes));
    expect(layers.length).toBeGreaterThanOrEqual(2);
    const photo = layers[0].picture;
    if (!photo) throw new Error('The photo layer has no pixels.');
    expect(photo.bits).toBe(out.bits);
    let off = 0;
    for (let x = 0; x < WIDTH; x++) {
      const v = photo.data[x * 4 + 1];
      const got = photo.linear ? encodedOf(v) : v;
      off = Math.max(off, Math.abs(got - EIGHT_LEVELS(x) / 255));
    }
    expect(off).toBeLessThanOrEqual(1e-6);
  });
}

test('a 16-bit picture saved as a layered Photoshop file at Auto keeps its 16 bits (P7)', async ({
  page,
}) => {
  await deepRamp(page, FINE);
  await addLayer(page, 'layer:fill', { color: '#336699', opacity: 50 });
  const file = await exported(page, { format: 'psd' });
  expect(file.mimeType).toBe('image/vnd.adobe.photoshop');
  expect((await readBack(file)).bits).toBe(16);
  const layers = await readPsdLayers(new Uint8Array(file.bytes));
  const photo = layers[0].picture;
  if (!photo) throw new Error('The photo layer has no pixels.');
  expect(photo.bits).toBe(16);
  let off = 0;
  for (let x = 0; x < WIDTH; x++) {
    off = Math.max(off, Math.abs(photo.data[x * 4 + 1] - FINE(x) / 65535));
  }
  expect(off).toBeLessThanOrEqual(1 / 65535);
});

test('sample and check say what is brighter than white, as the engine holds it (P7 WP8)', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 64, 64, '#ffffff');
  // A stop up: white's light twice over, which no 8- or 16-bit file holds.
  await addLayer(page, 'layer:exposure', { exposure: 1 });
  const { samples, histogram } = await call(
    page,
    'sample',
    {
      photoId: null,
      points: [{ x: 0.5, y: 0.5 }],
      size: null,
      region: null,
      upTo: null,
    },
    'ask',
  );
  const [white] = samples as { rgb: number[]; float?: number[] }[];
  expect(white.rgb).toEqual([255, 255, 255]);
  // sRGB's curve of twice white's light: 1.353.
  for (const value of white.float ?? []) {
    expect(value).toBeGreaterThan(1.3);
    expect(value).toBeLessThan(1.4);
  }
  expect(white.float).toHaveLength(3);
  expect(histogram).toBeUndefined();
  const { tone } = (await call(page, 'check', { photoId: null }, 'ask')) as {
    tone: { pastWhite?: number };
  };
  expect(tone.pastWhite).toBe(100);
});
