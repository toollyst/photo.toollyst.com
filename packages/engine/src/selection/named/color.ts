import { LINEAR_OF_BYTE, oklabOf } from '../../core/color/color-space';

/*
 * The color a thing is asked for in ("red umbrella"). The model that finds
 * things finds umbrellas, and minds their color little: so what is found
 * is looked at, inside its own edge (docs/build/items/A-05.md). A color is
 * no one place: gray to one is white to another, so they overlap, and a
 * thing is of each that enough of it is. Plain math.
 */

/** Lightness 0–1, how colorful, and which hue in degrees (Oklab's, 29 a red). */
type Look = (light: number, chroma: number, hue: number) => boolean;

const between = (hue: number, from: number, to: number) =>
  from < to ? hue >= from && hue < to : hue >= from || hue < to;

const COLORS: Record<string, Look> = {
  black: (l, c) => l < 0.36 && c < 0.05,
  white: (l, c) => l > 0.62 && c < 0.06,
  gray: (l, c) => l > 0.33 && l < 0.85 && c < 0.035,
  red: (l, c, h) => c >= 0.09 && l < 0.72 && between(h, 350, 42),
  orange: (l, c, h) => c >= 0.1 && l >= 0.55 && between(h, 38, 72),
  yellow: (l, c, h) => c >= 0.08 && l >= 0.6 && between(h, 72, 112),
  green: (_, c, h) => c >= 0.045 && between(h, 112, 195),
  blue: (_, c, h) => c >= 0.05 && between(h, 195, 292),
  purple: (_, c, h) => c >= 0.05 && between(h, 288, 335),
  pink: (l, c, h) => c >= 0.05 && l >= 0.6 && between(h, 325, 25),
  brown: (l, c, h) => c >= 0.03 && l < 0.62 && between(h, 20, 100),
};
const NEUTRAL = new Set(['black', 'white', 'gray']);
/** As much of a thing is its color: shadows are gray on any, so of a gray more. */
const SHARE = 0.2;
const NEUTRAL_SHARE = 0.35;

/** The color English words ask a thing in: the first of them, with a thing after it. Null for none. */
export function colorAsked(words: string): string | null {
  const [color, thing] = words
    .toLowerCase()
    .replace(/^\s*(?:an?|the|all|every)\s+/, '')
    .replace(/\bgrey\b/, 'gray')
    .split(/\s+/);
  return thing && Object.hasOwn(COLORS, color) ? color : null;
}

/**
 * Whether a thing is of a color: straight RGBA pixels, and how much of
 * each is the thing (0–1). Null when nothing of it is there.
 */
export function isOfColor(
  color: string,
  rgba: Uint8ClampedArray,
  much: ArrayLike<number>,
): boolean | null {
  const is = COLORS[color];
  const lab = [0, 0, 0];
  let [all, of] = [0, 0];
  for (let i = 0; i < much.length; i++) {
    // Its edge is half of something else.
    if (much[i] < 0.9) continue;
    all++;
    const at = i * 4;
    oklabOf(
      LINEAR_OF_BYTE[rgba[at]],
      LINEAR_OF_BYTE[rgba[at + 1]],
      LINEAR_OF_BYTE[rgba[at + 2]],
      lab,
    );
    const [l, a, b] = lab;
    const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
    if (is(l, Math.hypot(a, b), hue)) of++;
  }
  if (!all) return null;
  return of / all >= (NEUTRAL.has(color) ? NEUTRAL_SHARE : SHARE);
}
