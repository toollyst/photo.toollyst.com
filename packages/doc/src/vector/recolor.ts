import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { colorsOf, mapColors } from './colors';
import { named } from './paths';

/*
 * Illustrator's Recolor Artwork: the colors of layers changed together,
 * each color mapped to another (within a tolerance), or every color's hue,
 * saturation and lightness shifted. Only the layers' colors change (their
 * settings', their gradients', appearances' and meshes'), never words or
 * pictures.
 */

export type ColorMap = { from: string; to: string };

export type Recolor = {
  /** Colors to change into others; a color closer than `tolerance` counts. */
  map?: ColorMap[];
  /** How far (0–255, across red, green and blue) a color may be from `from`. */
  tolerance?: number;
  /** Degrees to turn every hue. */
  hue?: number;
  /** −100 to 100: grayer to more vivid. */
  saturation?: number;
  /** −100 to 100: darker to lighter. */
  lightness?: number;
};

const HEX = /^#[0-9a-f]{6}$/i;
/** And one seen through in part. */
const PAINTED = /^#[0-9a-f]{6}([0-9a-f]{2})?$/i;

type Rgb = [number, number, number];

const rgbOf = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1, 7), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};

const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

function hslOf([r, g, b]: Rgb): Rgb {
  const [x, y, z] = [r / 255, g / 255, b / 255];
  const max = Math.max(x, y, z);
  const min = Math.min(x, y, z);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h =
    max === x
      ? ((y - z) / d) % 6
      : max === y
        ? (z - x) / d + 2
        : (x - y) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}

function rgbOfHsl([h, s, l]: Rgb): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}

/** One color as `change` makes it, seen through as much as it was; itself when nothing applies. */
export function recolor(color: string, change: Recolor): string {
  if (!PAINTED.test(color)) return color;
  const seen = color.slice(7).toLowerCase();
  const rgb = rgbOf(color);
  const tolerance = change.tolerance ?? 0;
  for (const { from, to } of change.map ?? []) {
    if (!HEX.test(from) || !HEX.test(to)) continue;
    const other = rgbOf(from);
    const distance = Math.hypot(...rgb.map((c, i) => c - other[i]));
    if (distance <= tolerance) return to.toLowerCase() + seen;
  }
  const { hue = 0, saturation = 0, lightness = 0 } = change;
  if (!hue && !saturation && !lightness) return color;
  const [h, s, l] = hslOf(rgb);
  const shift = (value: number, by: number) =>
    by >= 0 ? value + (1 - value) * (by / 100) : value * (1 + by / 100);
  return (
    hexOf(
      rgbOfHsl([
        (h + hue + 360) % 360,
        shift(s, saturation),
        shift(l, lightness),
      ]),
    ) + seen
  );
}

/**
 * Recolors the layers `ids` (steps, or groups for what is on them; every
 * layer when empty). One undo; the ids of the steps changed. Null when no
 * color changes.
 */
export function recolorSteps(
  photo: PhotoDocument,
  ids: readonly string[],
  change: Recolor,
): Edit<string[]> | null {
  const chosen = new Set(
    (ids.length ? named(photo, ids) : photo.steps).map((step) => step.id),
  );
  const changed: string[] = [];
  const steps = photo.steps.map((step) => {
    if (!chosen.has(step.id)) return step;
    // A color the layer doesn't use now (a style turned off) stays; one
    // changed goes its own way from the swatch it followed.
    const next = mapColors(step, ({ color, used }) => {
      const to = used ? recolor(color, change) : color;
      return to === color ? null : { color: to, swatch: null };
    });
    if (next === step) return step;
    changed.push(step.id);
    return next;
  });
  if (!changed.length) return null;
  return {
    label: 'Recolor',
    steps,
    selection: photo.selection,
    result: changed,
  };
}

/** Which layers a recoloring is of: those named (steps, or groups for what is on them), or every one. */
const stepsIn = (photo: PhotoDocument, ids: readonly string[]) =>
  ids.length ? named(photo, ids) : photo.steps;

/**
 * Every color layers show now, once each, in the order the layers are in,
 * the top one's first; none are put together or left out for being alike.
 */
export function colorsUsed(
  photo: PhotoDocument,
  ids: readonly string[] = [],
): string[] {
  const colors = [...stepsIn(photo, ids)]
    .reverse()
    .flatMap((step) => colorsOf(step))
    .filter(({ used, color }) => used && HEX.test(color))
    .map(({ color }) => color.toLowerCase());
  return [...new Set(colors)];
}

/**
 * Layers recolored from how they were (`from`, the photo's steps as the
 * recoloring began), however they are now: a color tried after another
 * starts from the first one, so two that met on the way part again. All of
 * one go is one undo. Null when that is how they are.
 */
export function recolorFrom(
  photo: PhotoDocument,
  from: readonly Step[],
  ids: readonly string[],
  change: Recolor,
): Edit<string[]> | null {
  const start = { ...photo, steps: [...from] };
  const made = recolorSteps(start, ids, change);
  const steps = made?.steps ?? start.steps;
  if (JSON.stringify(steps) === JSON.stringify(photo.steps)) return null;
  return {
    label: 'Recolor',
    steps,
    selection: photo.selection,
    key: 'recolor',
    live: true,
    result: made?.result ?? [],
  };
}
