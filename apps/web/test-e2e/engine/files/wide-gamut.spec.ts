import {
  decodePngFloat,
  type FloatPicture,
  RGB_SPACES,
  type RgbSpaceId,
  toWorkingSpace,
  withIcc,
  writeIcc,
} from '@photo/engine/testing';
import { deepPng } from '@photo/test-assets';
import { callTool, expect, test } from '../../fixtures';
import { addLayer, openImage, start } from '../agent';

/*
 * G9 (docs/high-bit-pipeline.md §4): colors past sRGB in a Display P3,
 * Adobe RGB or ProPhoto file are kept when it is opened, edited and saved
 * in the same space: within ΔE 1 of what the file held. The files are made
 * in code, 16 bits a channel, each space's profile written by the engine's
 * own ICC writer and embedded (iCCP). The 8-bit engine brings every file
 * into sRGB's bytes, so the colors past it are clipped when it opens them:
 * those tests fail until P2 opens files into the 32-bit working space and
 * P7 carries it to the file, and are marked so; then the marks come off.
 */

const SPACES: RgbSpaceId[] = ['display-p3', 'adobe-rgb', 'prophoto-rgb'];

/**
 * Each space's colors, as 8-bit levels in that space (so an 8-bit file in
 * it holds them exactly): all but the gray past sRGB.
 */
const COLORS: Record<string, [number, number, number][]> = {
  'display-p3': [
    [0, 255, 0],
    [255, 0, 0],
    [0, 120, 255],
    [128, 128, 128],
  ],
  'adobe-rgb': [
    [0, 255, 0],
    [0, 200, 160],
    [30, 180, 60],
    [128, 128, 128],
  ],
  'prophoto-rgb': [
    [40, 230, 20],
    [230, 30, 120],
    [20, 60, 230],
    [128, 128, 128],
  ],
};

/** A patch's side, in pixels. */
const PATCH = 16;

/** A 16-bit PNG in `space`, its profile embedded: a patch of each of its colors. */
function wideFile(space: RgbSpaceId) {
  const colors = COLORS[space];
  const png = deepPng(PATCH * colors.length, PATCH, (x) => {
    const [r, g, b] = colors[Math.floor(x / PATCH)];
    return [r * 257, g * 257, b * 257];
  });
  const spec = RGB_SPACES[space];
  return {
    name: `${space}.png`,
    mimeType: 'image/png',
    buffer: Buffer.from(
      withIcc(new Uint8Array(png), 'image/png', writeIcc(spec), spec.name),
    ),
  };
}

/** sRGB's curve, odd round 0, for any value. */
const linearOf = (v: number) => {
  const a = Math.abs(v);
  return (
    Math.sign(v) * (a <= 0.04045 ? a / 12.92 : ((a + 0.055) / 1.055) ** 2.4)
  );
};

/** CIELAB (D65 white) of an extended sRGB color. */
function labOf([r, g, b]: number[]) {
  const [lr, lg, lb] = [r, g, b].map(linearOf);
  const xyz = [
    0.4124564 * lr + 0.3575761 * lg + 0.1804375 * lb,
    0.2126729 * lr + 0.7151522 * lg + 0.072175 * lb,
    0.0193339 * lr + 0.119192 * lg + 0.9503041 * lb,
  ];
  const white = [0.95047, 1, 1.08883];
  const f = (t: number) =>
    t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29;
  const [fx, fy, fz] = xyz.map((v, i) => f(v / white[i]));
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

/** Each patch's middle in the working space (extended sRGB), from a picture with its profile. */
function patchColors(picture: FloatPicture, count: number) {
  const working = toWorkingSpace(picture);
  return Array.from({ length: count }, (_, n) => {
    const p = ((PATCH / 2) * working.width + n * PATCH + PATCH / 2) * 4;
    return [...working.data.subarray(p, p + 3)];
  });
}

/** How far apart two colors look: CIE76 ΔE. */
const deltaE = (a: number[], b: number[]) => {
  const [la, lb] = [labOf(a), labOf(b)];
  return Math.hypot(la[0] - lb[0], la[1] - lb[1], la[2] - lb[2]);
};

const EXPORT_SETTINGS = {
  format: 'png',
  quality: null,
  limitKB: null,
  fit: null,
  width: null,
  height: null,
  long: null,
  short: null,
  megapixels: null,
  percent: null,
  unit: null,
  enlarge: null,
  ppi: null,
  colorSpace: null,
  sharpen: null,
  sharpenAmount: null,
  metadata: null,
  place: null,
  watermark: null,
  noWatermark: null,
  names: null,
  start: null,
};

/** The photo saved in `space` (Lightroom's Export with a color space), read back. */
async function savedIn(
  page: Parameters<typeof start>[0],
  photoId: string,
  space: RgbSpaceId,
) {
  const result = await callTool(
    page,
    'export_photos',
    {
      photoIds: [photoId],
      preset: null,
      settings: { ...EXPORT_SETTINGS, colorSpace: space },
      save: null,
    },
    'ask',
  );
  if (result.isError) throw new Error(`export_photos failed: ${result.text}`);
  const [file] = result.content as unknown as {
    resource: { mimeType: string; blob: string };
  }[];
  return decodePngFloat(Buffer.from(file.resource.blob, 'base64'));
}

for (const space of SPACES) {
  test(`the ${space} file made in code holds colors past sRGB`, async () => {
    // What the tests below ask of the app, checked here on our own
    // decoder: the profile goes in, and the colors read through it are
    // past sRGB (a channel below 0 or above 1), but the gray.
    const file = wideFile(space);
    const picture = await decodePngFloat(new Uint8Array(file.buffer));
    expect(picture.bits).toBe(16);
    expect(picture.profile).toBeDefined();
    const colors = patchColors(picture, COLORS[space].length);
    for (const [n, color] of colors.entries()) {
      const past = color.some((v) => v < -1e-3 || v > 1 + 1e-3);
      expect(past, `${space} color ${n}: ${color}`).toBe(n < colors.length - 1);
    }
  });

  test(`a ${space} file's colors past sRGB stay through opening, editing and saving in ${space} (G9)`, async ({
    page,
  }) => {
    test.fail(
      true,
      'The 8-bit engine opens every file into sRGB bytes, clipping the colors past it (until P2 and P7).',
    );
    await start(page);
    const file = wideFile(space);
    const source = patchColors(
      await decodePngFloat(new Uint8Array(file.buffer)),
      COLORS[space].length,
    );
    const photoId = await openImage(page, file);
    // An edit that gives back what it was given, through two layers: light
    // up a stop and down again.
    await addLayer(page, 'layer:exposure', { exposure: 1 }, null, photoId);
    await addLayer(page, 'layer:exposure', { exposure: -1 }, null, photoId);
    const saved = await savedIn(page, photoId, space);
    // Saved in the space asked for, its profile with it.
    expect(saved.profile).toBeDefined();
    const kept = patchColors(saved, source.length);
    for (const [n, color] of kept.entries()) {
      expect
        .soft(deltaE(color, source[n]), `${space} color ${n}`)
        .toBeLessThanOrEqual(1);
    }
  });
}
