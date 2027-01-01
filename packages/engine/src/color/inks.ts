import { labOf } from '../core/color/color-space';
import type { LutTable } from '../core/color/lut';
import {
  type ColorSettings,
  colorKey,
  conversions,
  GAMUT_LIMIT,
  pressProfile,
  printedLut,
} from './settings';
import { type BakedRgb, readBaked } from './transform';

/*
 * What a press does to a picture, to look at and to measure: how far each
 * color moves on paper (by how much, not only that it does), the plates on
 * their own, and how much ink comes together. All by the same settings the
 * file is separated with. Pure.
 */

/** The four inks' plates, in the order they are kept in. */
export const PLATES = ['c', 'm', 'y', 'k'] as const;
export type Plate = (typeof PLATES)[number];

/** Whether the settings' press prints inks: not an RGB printer, which mixes its own. */
export const printsInks = (settings?: ColorSettings) =>
  pressProfile(settings).spec.model === 'cmyk';

/** How far (ΔE) a color is moved where it is marked as strongly as can be. */
const FAR = 20;

/** A picture under marks: gray, and light enough that they stand out on it. */
const under = ([r, g, b]: readonly number[]) =>
  0.45 + 0.45 * (0.299 * r + 0.587 * g + 0.114 * b);

/** `part` (0–1) of a mark's color over a gray. */
const marked = (gray: number, mark: readonly number[], part: number) =>
  mark.map((v) => gray + (v - gray) * part);

/** The marks' colors: none that a photo's gray copy holds. */
const CHANGED = [0.86, 0.05, 0.5];
const OVER = [0.85, 0.12, 0.08];

/** How a mark starts, so its edge is seen, and grows to whole. */
const strength = (past: number) => 0.35 + 0.65 * Math.min(1, past);

/** ΔE (CIE 1976) from a color to how it prints. */
function moved(rgb: number[], shown: number[]) {
  const [a, b] = [rgb, shown].map(([x, y, z]) =>
    labOf(x * 255, y * 255, z * 255),
  );
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Where colors change on paper, by how much: from `GAMUT_LIMIT` on, stronger the further. */
export const changeLut = (settings?: ColorSettings): LutTable =>
  printedLut(settings, (rgb, _ink, shown) => {
    const past = moved(rgb, shown) - GAMUT_LIMIT;
    const gray = under(rgb);
    return past < 0
      ? [gray, gray, gray]
      : marked(gray, CHANGED, strength(past / (FAR - GAMUT_LIMIT)));
  });

/** Some of the plates: one alone in gray, as its film is, unless `inked`; several in their inks. */
export function platesLut(
  settings: ColorSettings | undefined,
  plates: readonly Plate[],
  inked = false,
): LutTable {
  const { shown } = conversions(settings);
  const on = PLATES.map((plate) => plates.includes(plate));
  const alone = plates.length === 1 && !inked ? on.indexOf(true) : -1;
  return printedLut(settings, (_rgb, ink) => {
    if (alone < 0) return shown(ink.map((v, i) => (on[i] ? v : 0)));
    const paper = 1 - ink[alone];
    return [paper, paper, paper];
  });
}

const totalOf = (ink: readonly number[]) =>
  ink.reduce((sum, v) => sum + v, 0) * 100;

/** Where the inks together go past `limit` %, stronger the further. */
export const totalLut = (
  settings: ColorSettings | undefined,
  limit: number,
): LutTable =>
  printedLut(settings, (rgb, ink) => {
    const past = totalOf(ink) - limit;
    const gray = under(rgb);
    return past <= 0
      ? [gray, gray, gray]
      : marked(gray, OVER, strength(past / 60));
  });

const readings = new Map<string, BakedRgb>();

/** How far each color moves and how much ink it takes, over a grid of them: read by blue, green, red, as a color table is kept. */
function readingTable(settings: ColorSettings | undefined): BakedRgb {
  const key = colorKey(settings);
  let table = readings.get(key);
  if (!table) {
    const inks = printsInks(settings);
    const { size, data } = printedLut(settings, (rgb, ink, shown) => [
      moved(rgb, shown),
      inks ? totalOf(ink) : 0,
      0,
    ]);
    table = { size, outputs: 3, data };
    if (readings.size >= 2) readings.delete(readings.keys().next().value ?? '');
    readings.set(key, table);
  }
  return table;
}

/**
 * RGBA pixels with where the inks together go past `limit` % marked, in
 * place, `more` of them (%) at a pixel than the press's four: what
 * `totalLut` shows of those alone.
 */
export function markOver(
  pixels: Uint8ClampedArray,
  settings: ColorSettings | undefined,
  limit: number,
  more: (p: number) => number,
) {
  const table = readingTable(settings);
  const out = [0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    const rgb = [pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255];
    readBaked(table, rgb[2], rgb[1], rgb[0], out);
    const past = out[1] + more(i >> 2) - limit;
    const gray = under(rgb);
    const shown =
      past <= 0 ? [gray, gray, gray] : marked(gray, OVER, strength(past / 60));
    for (let c = 0; c < 3; c++) pixels[i + c] = shown[c] * 255 + 0.5;
  }
}

/** What a picture's colors come to on paper. */
export type PressReading = {
  /** % of what shows that changes by `GAMUT_LIMIT` or more. */
  changed: number;
  /** The most ink together anywhere, %; null when the press prints none. */
  most: number | null;
  /** % of what shows with more ink than `limit`. */
  over: number;
};

/** Reads RGBA pixels for a press: how much changes, how much ink comes together. */
export function pressReading(
  pixels: Uint8ClampedArray,
  settings: ColorSettings | undefined,
  limit: number,
  /** Inks of their own at a pixel, %. */
  more: (p: number) => number = () => 0,
): PressReading {
  const table = readingTable(settings);
  const out = [0, 0, 0];
  let [shown, changed, over, most] = [0, 0, 0, 0];
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    shown++;
    readBaked(
      table,
      pixels[i + 2] / 255,
      pixels[i + 1] / 255,
      pixels[i] / 255,
      out,
    );
    if (out[0] >= GAMUT_LIMIT) changed++;
    const total = out[1] + more(i >> 2);
    if (total > limit) over++;
    if (total > most) most = total;
  }
  const share = (n: number) => (shown ? (n / shown) * 100 : 0);
  return {
    changed: share(changed),
    most: printsInks(settings) ? Math.round(most) : null,
    over: share(over),
  };
}

/** Where RGBA pixels change on paper: 255 in, 0 out, soft between just under and just past the limit. */
export function changeMask(
  pixels: Uint8ClampedArray,
  settings: ColorSettings | undefined,
): Uint8Array {
  const table = readingTable(settings);
  const out = [0, 0, 0];
  const mask = new Uint8Array(pixels.length >> 2);
  for (let p = 0; p < mask.length; p++) {
    const i = p * 4;
    if (!pixels[i + 3]) continue;
    readBaked(
      table,
      pixels[i + 2] / 255,
      pixels[i + 1] / 255,
      pixels[i] / 255,
      out,
    );
    mask[p] = Math.min(1, Math.max(0, out[0] - GAMUT_LIMIT + 0.5)) * 255 + 0.5;
  }
  return mask;
}
