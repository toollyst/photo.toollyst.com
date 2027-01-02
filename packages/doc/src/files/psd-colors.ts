import { rgbOfHsb } from '@photo/engine';

import type { PsdColor, PsdFile, PsdLayer, PsdPixels } from './psd';

/*
 * A Photoshop file with the colors it has (pure): the file library reads
 * every color as sRGB numbers, CMYK by an estimate, and Lab not at all. The
 * engine reads the layers' pixels and the named colors through the file's
 * mode and profile (`renderEngine.psdLayers`, `psdColorReader`); here they
 * are put where the library's were.
 */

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

/** `value` with each color in it (`color`, `fillColor`, `highlightColor` …) read, the rest as it is. */
function recolored<T>(value: T, read: ReadColor): T {
  if (Array.isArray(value)) return value.map((v) => recolored(v, read)) as T;
  // Pixels and a file's bytes are no plain objects.
  if (!value || Object.getPrototypeOf(value) !== Object.prototype) return value;
  const out: Record<string, unknown> = {};
  for (const [key, own] of Object.entries(value)) {
    const numbers =
      /color$/i.test(key) && own && typeof own === 'object'
        ? numbersOf(own as Record<string, number>)
        : null;
    if (numbers) {
      const [r, g, b] = read(numbers).map((v) => v * 255);
      out[key] = { r, g, b } satisfies PsdColor;
    } else out[key] = recolored(own, read);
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
  return read ? recolored(filled, read) : filled;
}
