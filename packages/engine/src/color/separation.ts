import { type ColorProfile, colorProfile, type Intent } from './icc';
import { readIcc, writeIcc } from './icc-file';
import { cmykProfile } from './ink';
import { pressBytes } from './press';
import { type RgbSpaceId, rgbProfile, srgbProfile } from './profiles';
import { colorProgram } from './program';
import {
  type ColorSettings,
  colorKey,
  pressProfile,
  resolveColor,
} from './settings';
import {
  applyBakedRgb,
  type BakedRgb,
  bakeRgb,
  colorTransform,
  readBaked,
} from './transform';

/*
 * Pictures to ink and back. Separating: RGB pixels to the CMYK the
 * document's press prints them with (its rendering intent and black point
 * compensation), with that press's profile to embed, as Photoshop's
 * Mode › CMYK. Showing: CMYK pixels through their profile (or the default
 * press) on screen, relative colorimetric with black point compensation,
 * Photoshop's defaults. Converting: RGB pixels as another RGB space's
 * numbers (Convert to Profile). The 8-bit engine bakes each conversion
 * into a table once; the GPU engine takes the separation and ink shown as
 * programs (`separationProgram`, `inkViewProgram`), the profiles' own
 * steps worked out for each pixel in floats. Pure.
 */

const conversions = new Map<string, BakedRgb>();

/** RGBA pixels (sRGB) as `space`'s numbers, in place, alpha kept. */
export function convertRgbPixels(
  pixels: Uint8ClampedArray,
  space: RgbSpaceId,
  options: { intent: Intent; blackPoint: boolean },
) {
  const key = JSON.stringify([space, options.intent, options.blackPoint]);
  let table = conversions.get(key);
  if (!table) {
    table = bakeRgb(
      colorTransform(srgbProfile(), rgbProfile(space), options),
      3,
    );
    conversions.set(key, table);
  }
  applyBakedRgb(pixels, table);
}

/** Points along each axis of a separation's table: files are held to a level of what the press's own tables say. */
const INK_GRID = 49;

const separations = new Map<string, { table: BakedRgb; icc: Uint8Array }>();

/** The settings' press, which must print inks. */
function inkPress(settings: ColorSettings | undefined): ColorProfile {
  const press = pressProfile(settings);
  if (press.spec.model !== 'cmyk') {
    throw new Error('The press is an RGB printer: it prints no inks.');
  }
  return press;
}

/** The press's ICC profile, to embed with its ink. */
export const inkProfileOf = (settings?: ColorSettings): Uint8Array =>
  inkPress(settings) && settings?.press
    ? pressBytes(settings.press)
    : writeIcc(inkPress(settings).spec);

function separation(settings: ColorSettings | undefined) {
  const resolved = resolveColor(settings);
  const key = colorKey(settings);
  let made = separations.get(key);
  if (!made) {
    const press = inkPress(settings);
    const toPress = colorTransform(srgbProfile(), press, {
      intent: resolved.intent,
      blackPoint: resolved.blackPoint,
    });
    made = {
      table: bakeRgb(toPress, 4, INK_GRID),
      icc: inkProfileOf(settings),
    };
    separations.set(key, made);
  }
  return made;
}

/**
 * RGBA pixels as ink for the settings' press: four bytes a pixel (0 none,
 * 255 full), alpha a byte a pixel, and the press's ICC profile.
 */
export function separatePixels(
  pixels: Uint8ClampedArray,
  settings?: ColorSettings,
): { ink: Uint8Array; alpha: Uint8Array; icc: Uint8Array } {
  const { table, icc } = separation(settings);
  const count = pixels.length >> 2;
  const ink = new Uint8Array(count * 4);
  const alpha = new Uint8Array(count);
  const out = [0, 0, 0, 0];
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    readBaked(
      table,
      pixels[i] / 255,
      pixels[i + 1] / 255,
      pixels[i + 2] / 255,
      out,
    );
    for (let c = 0; c < 4; c++) ink[i + c] = out[c] * 255 + 0.5;
    alpha[p] = pixels[i + 3];
  }
  return { ink, alpha, icc };
}

/**
 * The settings' separation as the steps the GPU takes for each pixel
 * (`colorProgram`, four channels out: C, M, Y, K, 0 none – 1 full): the
 * pixel as it is, past sRGB too (as the proof takes it, RT-123), into the
 * press by its rendering intent and black point compensation, read from
 * the press's own tables, which hold it to their domain as a CMM does.
 * Nothing is worked out into a grid of results first.
 */
export function separationProgram(settings?: ColorSettings): Float32Array {
  const press = inkPress(settings);
  const { intent, blackPoint } = resolveColor(settings);
  const ways = { intent, blackPoint };
  return colorProgram(4, (steps) => {
    steps.fromWorkingSpace();
    steps.map(srgbProfile(), press, ways);
    steps.fromPcs(press, intent);
  });
}

/**
 * Ink (C, M, Y, K, four channels in) shown, as the steps the GPU takes for
 * each pixel: through `icc` when it is a CMYK profile, else the default
 * press, relative colorimetric with black point compensation as `inkToRgb`
 * shows it, into the working space unclipped: a color the press prints
 * past sRGB (its cyan) stays below 0, not cut to sRGB's edge.
 */
export function inkViewProgram(icc?: Uint8Array): Float32Array {
  const profile = profileOf(icc) ?? cmykProfile();
  const screen = srgbProfile();
  return colorProgram(3, (steps) => {
    steps.toPcs(profile, 'relative');
    steps.map(profile, screen, { intent: 'relative', blackPoint: true });
    steps.toWorkingSpace();
  });
}

/** Black's steps the CMYK → RGB tables are baked at; between them, mixed. */
const K_STEPS = 16;

function shownThrough(profile: ColorProfile): BakedRgb[] {
  const toScreen = colorTransform(profile, srgbProfile(), {
    intent: 'relative',
    blackPoint: true,
  });
  return Array.from({ length: K_STEPS + 1 }, (_, k) =>
    bakeRgb((cmy) => toScreen([...cmy, k / K_STEPS]), 3, 17),
  );
}

let pressShown: BakedRgb[] | undefined;

/** A CMYK profile from ICC bytes; none when they are not one. */
function profileOf(icc: Uint8Array | undefined): ColorProfile | undefined {
  if (!icc?.length) return undefined;
  try {
    const spec = readIcc(icc);
    return spec.model === 'cmyk' ? colorProfile(spec) : undefined;
  } catch {
    return undefined;
  }
}

/** Ink (0–1 each) as sRGB into `out`, 0–1. */
export type InkReader = (
  c: number,
  m: number,
  y: number,
  k: number,
  out: number[],
) => void;

/** How ink shows: through `icc` when it is a CMYK profile, else the default press. */
export function inkReader(icc?: Uint8Array): InkReader {
  const own = profileOf(icc);
  if (!own) pressShown ??= shownThrough(cmykProfile());
  const tables = own ? shownThrough(own) : (pressShown as BakedRgb[]);
  const low = [0, 0, 0];
  const high = [0, 0, 0];
  return (c, m, y, black, out) => {
    const k = Math.min(1, Math.max(0, black)) * K_STEPS;
    const at = Math.min(K_STEPS - 1, Math.floor(k));
    const t = k - at;
    readBaked(tables[at], c, m, y, low);
    readBaked(tables[at + 1], c, m, y, high);
    for (let o = 0; o < 3; o++) out[o] = low[o] + (high[o] - low[o]) * t;
  };
}

/** Shows ink (four bytes a pixel) as RGB in `rgba` (its alpha kept), as `inkReader` reads it. */
export function inkToRgb(
  ink: Uint8Array,
  rgba: Uint8ClampedArray,
  icc?: Uint8Array,
) {
  const read = inkReader(icc);
  const rgb = [0, 0, 0];
  for (let i = 0; i < ink.length; i += 4) {
    read(
      ink[i] / 255,
      ink[i + 1] / 255,
      ink[i + 2] / 255,
      ink[i + 3] / 255,
      rgb,
    );
    for (let o = 0; o < 3; o++) rgba[i + o] = rgb[o] * 255 + 0.5;
  }
}
