/*
 * A variable font's axes (Photoshop's and Illustrator's variable font
 * sliders: weight, width, slant, optical size, and any the font has its
 * own), as text keeps them: CSS's font-variation-settings, e.g.
 * `"wght" 650, "wdth" 80`. A tag is the axis's four letters, its value a
 * number in the axis's own units. Pure.
 */

/** Axis values by tag. */
export type FontVariations = Record<string, number>;

/** At most this many axes on one text. */
const MOST = 16;

const TAG = /^[\x20-\x7e]{4}$/;

/**
 * The axes a value sets: `"wght" 650, "wdth" 80` (quotes and commas may be
 * left out), or an object of tag → number. Unknown pieces are left out; a
 * later value for a tag wins. Empty when it sets none.
 */
export function parseVariations(value: unknown): FontVariations {
  const out: FontVariations = {};
  const put = (tag: string, n: number) => {
    if (!TAG.test(tag) || !Number.isFinite(n)) return;
    if (!(tag in out) && Object.keys(out).length >= MOST) return;
    out[tag] = Math.round(n * 1000) / 1000;
  };
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [tag, n] of Object.entries(value)) {
      if (typeof n === 'number') put(tag, n);
    }
    return out;
  }
  if (typeof value !== 'string') return out;
  // A quoted tag may be any four letters; an unquoted one, letters and digits.
  const pair =
    /(?:"([\x20-\x7e]{4})"|'([\x20-\x7e]{4})'|\b([A-Za-z0-9]{4}))\s+(-?\d*\.?\d+)/g;
  for (const [, double, single, bare, n] of value.matchAll(pair)) {
    put(double ?? single ?? bare, Number(n));
  }
  return out;
}

/** Axes written as text keeps them: `"wght" 650, "wdth" 80`; '' for none. */
export const variationsText = (axes: FontVariations) =>
  Object.entries(axes)
    .map(([tag, n]) => `"${tag}" ${n}`)
    .join(', ');

/**
 * `axes` changed by `change`: a number sets that axis, null takes it off
 * (back to the font's default).
 */
export function changeVariations(
  axes: FontVariations,
  change: Record<string, number | null>,
): FontVariations {
  const out = { ...axes };
  const set: FontVariations = {};
  for (const [tag, n] of Object.entries(change)) {
    if (n === null) delete out[tag];
    else set[tag] = n;
  }
  return parseVariations({ ...out, ...set });
}

/** One axis of a variable font. */
export type FontAxis = {
  tag: string;
  /** Its name in the font, e.g. "Weight". */
  name: string;
  min: number;
  default: number;
  max: number;
};

/** A variable font's named instance (Photoshop's style menu), e.g. "Bold Condensed". */
export type FontInstance = { name: string; axes: FontVariations };

/** What a font varies: its axes and named instances; none for a font that doesn't. */
export type FontAxes = { axes: FontAxis[]; instances: FontInstance[] };

/** `axes` held to what the font has: each to its range; axes it hasn't left out. */
export function withinAxes(
  axes: FontVariations,
  font: readonly FontAxis[],
): FontVariations {
  const out: FontVariations = {};
  for (const axis of font) {
    const n = axes[axis.tag];
    if (n !== undefined)
      out[axis.tag] = Math.min(axis.max, Math.max(axis.min, n));
  }
  return out;
}
