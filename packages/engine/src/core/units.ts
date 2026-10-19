/*
 * Lengths in the units Photoshop and Illustrator measure in: pixels,
 * inches, centimeters, millimeters, points, picas, and percent of a side.
 * A document's resolution (pixels an inch) ties the print units to its
 * pixels. Pure.
 */

export const UNITS = ['px', 'in', 'cm', 'mm', 'pt', 'pc', '%'] as const;
export type Unit = (typeof UNITS)[number];

/** The pixels an inch when a document says none: Photoshop's for the screen. */
export const DEFAULT_PPI = 72;

/** Inches in one of each print unit. */
const INCHES: Record<Exclude<Unit, 'px' | '%'>, number> = {
  in: 1,
  cm: 1 / 2.54,
  mm: 1 / 25.4,
  pt: 1 / 72,
  pc: 1 / 6,
};

export const isUnit = (value: unknown): value is Unit =>
  UNITS.includes(value as Unit);

/**
 * `value` in `unit` as pixels at `ppi`; percent of `of` pixels (the side
 * it is along). Null for percent without a side.
 */
export function toPixels(
  value: number,
  unit: Unit,
  ppi = DEFAULT_PPI,
  of?: number,
): number | null {
  if (unit === 'px') return value;
  if (unit === '%') return of === undefined ? null : (value / 100) * of;
  return value * INCHES[unit] * ppi;
}

/** `pixels` in `unit` at `ppi`; percent of `of`. Null for percent without a side. */
export function fromPixels(
  pixels: number,
  unit: Unit,
  ppi = DEFAULT_PPI,
  of?: number,
): number | null {
  if (unit === 'px') return pixels;
  if (unit === '%') return of ? (pixels / of) * 100 : null;
  return pixels / (INCHES[unit] * ppi);
}

const LENGTH = /^\s*(-?\d+(?:\.\d+)?|-?\.\d+)\s*(px|in|cm|mm|pt|pc|%)?\s*$/;

/**
 * A length as people write it ("210mm", "2 in", "50%", "300" or 300 for
 * pixels) in pixels at `ppi`; percent of `of`. Null when it reads as none.
 */
export function parseLength(
  given: string | number,
  ppi = DEFAULT_PPI,
  of?: number,
): number | null {
  if (typeof given === 'number') return Number.isFinite(given) ? given : null;
  const match = LENGTH.exec(given);
  if (!match) return null;
  return toPixels(Number(match[1]), (match[2] as Unit) ?? 'px', ppi, of);
}
