import { getLayerSpec, layerKindOf, layerSchema } from '@photo/engine';

import type { PhotoDocument } from '../document';
import type { Edit } from '../edit';
import { named } from './paths';

/*
 * Illustrator's Recolor Artwork: the colors of layers changed together,
 * each color mapped to another (within a tolerance), or every color's hue,
 * saturation and lightness shifted. Only the layers' color settings and
 * gradient colors change, never words or pictures.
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

type Rgb = [number, number, number];

const rgbOf = (hex: string): Rgb => {
  const value = Number.parseInt(hex.slice(1), 16);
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

/** One color as `change` makes it; itself when nothing applies. */
export function recolor(color: string, change: Recolor): string {
  if (!HEX.test(color)) return color;
  const rgb = rgbOf(color);
  const tolerance = change.tolerance ?? 0;
  for (const { from, to } of change.map ?? []) {
    if (!HEX.test(from) || !HEX.test(to)) continue;
    const other = rgbOf(from);
    const distance = Math.hypot(...rgb.map((c, i) => c - other[i]));
    if (distance <= tolerance) return to.toLowerCase();
  }
  const { hue = 0, saturation = 0, lightness = 0 } = change;
  if (!hue && !saturation && !lightness) return color;
  const [h, s, l] = hslOf(rgb);
  const shift = (value: number, by: number) =>
    by >= 0 ? value + (1 - value) * (by / 100) : value * (1 + by / 100);
  return hexOf(
    rgbOfHsl([
      (h + hue + 360) % 360,
      shift(s, saturation),
      shift(l, lightness),
    ]),
  );
}

/**
 * A layer's value with its colors changed: a color, a gradient's colors, a
 * text's ranges', a Live Paint's faces' and edges'.
 */
function recolored(value: unknown, type: string, change: Recolor): unknown {
  if (type === 'color' && typeof value === 'string')
    return recolor(value, change);
  if (type === 'appearance' && Array.isArray(value)) {
    // Each entry's color, its gradient's end and the colors between.
    return value.map((entry) => {
      if (typeof entry !== 'object' || !entry) return entry;
      const next = { ...entry };
      for (const key of ['color', 'end'] as const) {
        if (typeof next[key] === 'string') {
          next[key] = recolor(next[key], change);
        }
      }
      if (Array.isArray(next.stops)) {
        next.stops = recolored(next.stops, 'stops', change);
      }
      return next;
    });
  }
  if (type === 'runs' && Array.isArray(value)) {
    // A text's styled ranges, each its own color.
    return value.map((run) =>
      typeof run === 'object' && run && typeof run.color === 'string'
        ? { ...run, color: recolor(run.color, change) }
        : run,
    );
  }
  if ((type === 'stops' || type === 'paints') && Array.isArray(value)) {
    return value.map((stop) =>
      typeof stop === 'object' && stop && typeof stop.color === 'string'
        ? { ...stop, color: recolor(stop.color, change) }
        : stop,
    );
  }
  return value;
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
    const kind = chosen.has(step.id) ? layerKindOf(step.toolId) : null;
    const spec = kind ? getLayerSpec(kind) : null;
    if (!spec) return step;
    const schema = layerSchema(spec);
    let values = step.values;
    const full = {
      ...Object.fromEntries(
        Object.entries(schema).map(([key, prop]) => [key, prop.default]),
      ),
      ...step.values,
    };
    for (const [key, prop] of Object.entries(schema)) {
      // A color the layer doesn't use now (a style turned off) stays.
      if (!(key in values) || prop.visible?.(full) === false) continue;
      const next = recolored(values[key], prop.type, change);
      if (JSON.stringify(next) === JSON.stringify(values[key])) continue;
      values = { ...values, [key]: next };
    }
    if (values === step.values) return step;
    changed.push(step.id);
    return { ...step, values };
  });
  if (!changed.length) return null;
  return {
    label: 'Recolor',
    steps,
    selection: photo.selection,
    result: changed,
  };
}
