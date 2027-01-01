import type { LutTable } from '../core/color/lut';
import { hashString, stableStringify } from '../core/hash';
import { changeLut, PLATES, type Plate, platesLut, totalLut } from './inks';
import { knowPress, pressBytes } from './press';
import { runProgram } from './program';
import {
  type ColorSettings,
  colorSettingsOf,
  distanceProgram,
  GAMUT_LIMIT,
  gamutLut,
  proofLut,
  proofProgram,
  resolveColor,
} from './settings';

/*
 * The document's color settings shown on the picture (Photoshop's Proof
 * Colors and Gamut Warning), as an asset the LUT layer reads in place of a
 * table: what to show and the settings, named by them, so the same
 * settings are the same asset (and the GPU keeps what it made from them
 * once, `assetTable`). The 8-bit engine reads it as the color table it
 * always made (`proofLut`, `gamutLut`); the GPU engine works it out for
 * each pixel from the profiles (`proofProgram`, `distanceProgram`): the
 * proof as exact as floats, the warning's edge where each pixel's own
 * distance from what prints crosses `GAMUT_LIMIT`. Pure.
 */

/** The media type of a color view kept as an asset. */
export const COLOR_VIEW_FILE_TYPE = 'application/x-toollyst-color-view';

/**
 * What a color view shows: the picture as it prints, what will not print
 * in gray, what changes on paper and by how much, some of the plates, or
 * where too much ink comes together.
 */
export type ColorShow =
  | 'colors'
  | 'gamut'
  | 'change'
  /** One alone is in gray, as its film is, unless it is asked `inked`. */
  | { plates: Plate[]; inked?: true }
  | { over: number };

export type ColorView = { show: ColorShow; settings: ColorSettings };

const isShow = (show: unknown): show is ColorShow => {
  if (show === 'colors' || show === 'gamut' || show === 'change') return true;
  if (!show || typeof show !== 'object') return false;
  const { plates, over } = show as { plates?: unknown; over?: unknown };
  return (
    typeof over === 'number' ||
    (Array.isArray(plates) && plates.every((plate) => PLATES.includes(plate)))
  );
};

/** The settings as they resolve, so settings that mean the same are one asset. */
function canonical(settings: ColorSettings | undefined): ColorSettings {
  const { cmyk, intent, blackPoint, proof } = resolveColor(settings);
  return {
    cmyk,
    intent,
    blackPoint,
    proof,
    ...(settings?.press ? { press: settings.press } : {}),
  };
}

/** A color view as an asset: its id, named by what it shows, and its file, made when it is asked for. */
export function colorViewAsset(
  settings: ColorSettings | undefined,
  show: ColorShow,
): { id: string; blob: Blob } {
  const text = stableStringify({ show, settings: canonical(settings) });
  const press = settings?.press;
  return {
    id: `view-${hashString(text)}${hashString(`${text}.`)}`,
    // A printer's tables go with it, past the JSON's end: the worker has
    // no other way to them.
    get blob() {
      return new Blob(
        press && 'asset' in press
          ? [text, END, pressBytes(press) as Uint8Array<ArrayBuffer>]
          : [text],
        { type: COLOR_VIEW_FILE_TYPE },
      );
    },
  };
}

/** Between the JSON, which holds no such byte, and a press's tables. */
const END = '\0';

/** The color view an asset's bytes hold; null when they are not one. */
export function readColorView(
  source: ArrayBuffer | Uint8Array,
): ColorView | null {
  const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
  // JSON of an object, as `colorViewAsset` writes it.
  if (bytes[0] !== 0x7b) return null;
  const end = bytes.indexOf(0);
  try {
    const raw = JSON.parse(
      new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end)),
    ) as { show?: unknown; settings?: unknown };
    if (!isShow(raw.show)) return null;
    const settings = colorSettingsOf(raw.settings) ?? {};
    const { press } = settings;
    if (end >= 0 && press && 'asset' in press) {
      knowPress(press.asset, bytes.slice(end + 1));
    }
    return { show: raw.show, settings };
  } catch {
    return null;
  }
}

/** A color view as the 8-bit engine reads it: a color table. */
export function colorViewTable({ show, settings }: ColorView): LutTable {
  if (show === 'colors') return proofLut(settings);
  if (show === 'gamut') return gamutLut(settings);
  if (show === 'change') return changeLut(settings);
  return 'plates' in show
    ? platesLut(settings, show.plates, show.inked)
    : totalLut(settings, show.over);
}

/**
 * A color view as the GPU engine works it out for each pixel: the program
 * it runs (`colorProgram`), and for the warning the distance at which a
 * pixel turns gray; null for one it reads as its table.
 */
export function colorViewProgram({ show, settings }: ColorView): {
  program: Float32Array;
  limit: number | null;
} | null {
  if (show === 'gamut') {
    return { program: distanceProgram(settings), limit: GAMUT_LIMIT };
  }
  return show === 'colors'
    ? { program: proofProgram(settings), limit: null }
    : null;
}

/** The gray the warning shows what will not print in, as Photoshop's. */
export const WARNING_GRAY = 0.5;

/**
 * A working-space color (any number) as the GPU shows it through a view
 * (`colorViewProgram`), worked out on the CPU the same way: for tests and
 * the bench. Never clipped to sRGB on the way in.
 */
export function viewedColor(
  { program, limit }: NonNullable<ReturnType<typeof colorViewProgram>>,
  rgb: readonly number[],
): number[] {
  const out = runProgram(program, rgb[0], rgb[1], rgb[2]);
  if (limit === null) return out.slice(0, 3);
  return out[0] >= limit
    ? [WARNING_GRAY, WARNING_GRAY, WARNING_GRAY]
    : rgb.slice(0, 3);
}
