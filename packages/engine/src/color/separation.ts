import { type ColorProfile, colorProfile, type Intent } from './icc';
import { readIcc, writeIcc } from './icc-file';
import { cmykProfile } from './ink';
import { type RgbSpaceId, rgbProfile, srgbProfile } from './profiles';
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
 * numbers (Convert to Profile). All bake the conversion into tables once.
 * Pure.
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

const separations = new Map<string, { table: BakedRgb; icc: Uint8Array }>();

function separation(settings: ColorSettings | undefined) {
  const resolved = resolveColor(settings);
  const key = colorKey(settings);
  let made = separations.get(key);
  if (!made) {
    const press = pressProfile(settings);
    if (press.spec.model !== 'cmyk') {
      throw new Error('The press is an RGB printer: it prints no inks.');
    }
    const toPress = colorTransform(srgbProfile(), press, {
      intent: resolved.intent,
      blackPoint: resolved.blackPoint,
    });
    made = { table: bakeRgb(toPress, 4), icc: writeIcc(press.spec) };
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

/**
 * Shows ink (four bytes a pixel) as RGB in `rgba` (its alpha kept): through
 * `icc` when it is a CMYK profile, else the default press.
 */
export function inkToRgb(
  ink: Uint8Array,
  rgba: Uint8ClampedArray,
  icc?: Uint8Array,
) {
  const own = profileOf(icc);
  if (!own) pressShown ??= shownThrough(cmykProfile());
  const tables = own ? shownThrough(own) : (pressShown as BakedRgb[]);
  const low = [0, 0, 0];
  const high = [0, 0, 0];
  for (let i = 0; i < ink.length; i += 4) {
    const c = ink[i] / 255;
    const m = ink[i + 1] / 255;
    const y = ink[i + 2] / 255;
    const k = (ink[i + 3] / 255) * K_STEPS;
    const at = Math.min(K_STEPS - 1, Math.floor(k));
    const t = k - at;
    readBaked(tables[at], c, m, y, low);
    readBaked(tables[at + 1], c, m, y, high);
    for (let o = 0; o < 3; o++)
      rgba[i + o] = (low[o] + (high[o] - low[o]) * t) * 255 + 0.5;
  }
}
