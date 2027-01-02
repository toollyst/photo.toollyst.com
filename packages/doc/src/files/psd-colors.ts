import { rgbOfHsb } from '@photo/engine';

import {
  colorFromPsd,
  type PsdColor,
  type PsdFile,
  type PsdGradient,
  type PsdLayer,
  type PsdPixels,
} from './psd';

/*
 * A Photoshop file with the colors it has (pure): the file library reads
 * every color as sRGB numbers, CMYK by an estimate, and Lab not at all. The
 * engine reads the layers' pixels and the named colors through the file's
 * mode and profile (`renderEngine.psdLayers`, `psdColorReader`); here they
 * are put where the library's were.
 */

type PsdColorStop = NonNullable<PsdGradient['colorStops']>[number];

/** A color in numbers 0–1 (RGB, gray as light, or the four inks) as sRGB, 0–1. */
type ReadColor = (values: readonly number[]) => number[];

/** A named color's numbers as `ReadColor` takes them; null for one in a space of its own (Lab). */
function numbersOf(color: Record<string, number>): number[] | null {
  if ('r' in color) return [color.r, color.g, color.b].map((v) => v / 255);
  if ('fr' in color) return [color.fr, color.fg, color.fb];
  if ('c' in color) {
    return [color.c, color.m, color.y, color.k].map((v) => v / 255);
  }
  if ('h' in color) {
    return rgbOfHsb(color.h * 360, color.s * 100, color.b * 100).map(
      (v) => v / 255,
    );
  }
  // Gray counts ink.
  if ('k' in color) return [1 - color.k / 255];
  return null;
}

type Numbers = Record<string, number>;

const isColor = (key: string, value: unknown): value is Numbers =>
  /color$/i.test(key) && !!value && typeof value === 'object';

/** So many colors between two are worked out where the file mixes them by other numbers than ours. */
const STEPS = 16;
/** Closer than this in every channel (0–255), nobody sees which numbers were mixed. */
const SAME = 2;

/**
 * A gradient's colors with those between two that only the file's own
 * numbers go through: Photoshop's Classic mixes by them (ink, Lab, light
 * in a linear profile), ours by sRGB's. Each color is as `shown` makes it.
 */
function mixedInFile(
  stops: readonly PsdColorStop[],
  smoothness: number,
  shown: (color: Numbers) => PsdColor,
): PsdColorStop[] {
  const sorted = [...stops].sort((a, b) => a.location - b.location);
  const made = sorted.map((stop) => ({
    ...stop,
    color: shown(stop.color as Numbers),
  }));
  return made.flatMap((stop, i) => {
    const before = sorted[i - 1];
    if (!before || before.location >= stop.location) return [stop];
    const [a, b] = [before.color, sorted[i].color] as Numbers[];
    const keys = Object.keys(a);
    if (keys.join() !== Object.keys(b).join()) return [stop];
    const near = rgbOf(made[i - 1].color);
    const far = rgbOf(stop.color);
    const half = Math.min(0.99, Math.max(0.01, stop.midpoint));
    let off = 0;
    const between = Array.from({ length: STEPS - 1 }, (_, k) => {
      const at = (k + 1) / STEPS;
      const u =
        at < half ? (at / half) * 0.5 : 0.5 + ((at - half) / (1 - half)) * 0.5;
      const t = u + (smoothness / 2) * (u * u * (3 - 2 * u) - u);
      const color = shown(
        Object.fromEntries(
          keys.map((key) => [key, a[key] + (b[key] - a[key]) * t]),
        ),
      );
      rgbOf(color).forEach((v, c) => {
        off = Math.max(off, Math.abs(v - (near[c] + (far[c] - near[c]) * t)));
      });
      return {
        color,
        location: before.location + (stop.location - before.location) * at,
        midpoint: 0.5,
      };
    });
    return off < SAME ? [stop] : [...between, { ...stop, midpoint: 0.5 }];
  });
}

const rgbOf = (color: PsdColor) => {
  const hex = Number.parseInt(colorFromPsd(color).slice(1), 16);
  return [hex >> 16, (hex >> 8) & 255, hex & 255];
};

/** `value` with each color in it (`color`, `fillColor`, `highlightColor` …) read, its gradients mixed as the file mixes them, the rest as it is; `method`: how the one it is in says its gradient is mixed. */
function recolored<T>(value: T, read: ReadColor, method?: unknown): T {
  if (Array.isArray(value)) return value.map((v) => recolored(v, read)) as T;
  // Pixels and a file's bytes are no plain objects.
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const shown = (color: Numbers): PsdColor => {
    const numbers = numbersOf(color);
    if (!numbers) return color as PsdColor;
    const [r, g, b] = read(numbers).map((v) => v * 255);
    return { r, g, b };
  };
  const out: Record<string, unknown> = {};
  const how =
    (value as { interpolationMethod?: unknown }).interpolationMethod ?? method;
  for (const [key, own] of Object.entries(value)) {
    if (isColor(key, own)) out[key] = shown(own);
    else if (key === 'colorStops' && (how ?? 'classic') === 'classic') {
      const { smoothness = 1 } = value as { smoothness?: number };
      out[key] = mixedInFile(own as PsdColorStop[], smoothness, shown);
    } else out[key] = recolored(own, read, how);
  }
  return out as T;
}

/**
 * The file with its layers' `pixels` (each record's, in the file's order:
 * a group's closing mark, its layers, then the group itself) and its named
 * colors through `read`. Files whose records are not as many as the
 * library's layers keep the library's pixels.
 */
export function psdInOwnColors(
  psd: PsdFile,
  pixels: readonly (PsdPixels | null)[],
  read: ReadColor | null,
): PsdFile {
  let at = 0;
  const placed = (layers: PsdLayer[]): PsdLayer[] =>
    layers.map((layer) => {
      if (layer.children) {
        at++;
        const children = placed(layer.children);
        at++;
        return { ...layer, children };
      }
      const own = pixels[at++];
      return own && layer.imageData
        ? { ...layer, imageData: { ...own, done: true } }
        : layer;
    });
  const own = placed(psd.children ?? []);
  const children = at === pixels.length ? own : psd.children;
  const filled = { ...psd, ...(children ? { children } : {}) };
  if (!read) return filled;
  const patterns = psd.patterns?.map((pattern) => ({
    ...pattern,
    data: recoloredPixels(pattern.data, read),
  }));
  return recolored({ ...filled, ...(patterns ? { patterns } : {}) }, read);
}

/** A pattern's pixels (straight RGBA) through `read`, each color read once. */
function recoloredPixels(data: Uint8Array, read: ReadColor): Uint8Array {
  const out = data.slice();
  const known = new Map<number, number[]>();
  for (let i = 0; i < data.length; i += 4) {
    const now = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    let shown = known.get(now);
    if (!shown) {
      shown = read([data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]);
      known.set(now, shown);
    }
    for (let c = 0; c < 3; c++) {
      out[i + c] = Math.round(Math.min(1, Math.max(0, shown[c])) * 255);
    }
  }
  return out;
}
