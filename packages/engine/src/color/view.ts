import { hashString, stableStringify } from '../core/hash';
import type { LutTable } from '../core/lut';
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

/** What a color view shows: the picture as it prints, or what will not print. */
export type ColorShow = 'colors' | 'gamut';

export type ColorView = { show: ColorShow; settings: ColorSettings };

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

/** A color view as an asset: its file and an id named by what it shows. */
export function colorViewAsset(
  settings: ColorSettings | undefined,
  show: ColorShow,
): { id: string; blob: Blob } {
  const text = stableStringify({ show, settings: canonical(settings) });
  return {
    id: `view-${show}-${hashString(text)}${hashString(`${text}.`)}`,
    blob: new Blob([text], { type: COLOR_VIEW_FILE_TYPE }),
  };
}

/** The color view an asset's bytes hold; null when they are not one. */
export function readColorView(
  source: ArrayBuffer | Uint8Array,
): ColorView | null {
  const bytes = source instanceof Uint8Array ? source : new Uint8Array(source);
  // JSON of an object, as `colorViewAsset` writes it.
  if (bytes[0] !== 0x7b) return null;
  try {
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as {
      show?: unknown;
      settings?: unknown;
    };
    if (raw.show !== 'colors' && raw.show !== 'gamut') return null;
    return { show: raw.show, settings: colorSettingsOf(raw.settings) ?? {} };
  } catch {
    return null;
  }
}

/** A color view as the 8-bit engine reads it: a color table. */
export const colorViewTable = (view: ColorView): LutTable =>
  (view.show === 'gamut' ? gamutLut : proofLut)(view.settings);

/**
 * A color view as the GPU engine works it out for each pixel: the program
 * it runs (`colorProgram`), and for the warning the distance at which a
 * pixel turns gray.
 */
export function colorViewProgram(view: ColorView): {
  program: Float32Array;
  limit: number | null;
} {
  return view.show === 'gamut'
    ? { program: distanceProgram(view.settings), limit: GAMUT_LIMIT }
    : { program: proofProgram(view.settings), limit: null };
}

/** The gray the warning shows what will not print in, as Photoshop's. */
export const WARNING_GRAY = 0.5;

/**
 * A color (0–1 each) as the GPU shows it through a view (`colorViewProgram`),
 * worked out on the CPU the same way: for tests and the bench.
 */
export function viewedColor(
  { program, limit }: ReturnType<typeof colorViewProgram>,
  rgb: readonly number[],
): number[] {
  const clamped = rgb.map((v) => Math.min(1, Math.max(0, v)));
  const out = runProgram(program, clamped[0], clamped[1], clamped[2]);
  if (limit === null) return out.slice(0, 3);
  return out[0] >= limit
    ? [WARNING_GRAY, WARNING_GRAY, WARNING_GRAY]
    : rgb.slice(0, 3);
}
