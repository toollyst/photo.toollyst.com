import { hexOfRgb, hsbOf, rgbOfHex } from './color-space';

/*
 * Illustrator's Color Guide and Adobe Color's harmony rules: colors that go
 * with a base color, found on the painter's color wheel (red, yellow and
 * blue a third apart, as artists mix them, so a complement of red is
 * green), and the guide's variations of a group: tints and shades, warm
 * and cool, vivid and muted. Pure.
 */

export const HARMONY_RULES = [
  'analogous',
  'monochromatic',
  'triad',
  'complementary',
  'split-complementary',
  'square',
  'compound',
  'shades',
] as const;
export type HarmonyRule = (typeof HARMONY_RULES)[number];

export const VARIATIONS = ['tints-shades', 'warm-cool', 'vivid-muted'] as const;
export type Variation = (typeof VARIATIONS)[number];

/** RGB hues and the painter's wheel's, where they meet: red, orange, yellow, green, blue, violet. */
const WHEEL: [number, number][] = [
  [0, 0],
  [30, 60],
  [60, 120],
  [120, 180],
  [240, 240],
  [300, 300],
  [360, 360],
];

const between = (pairs: [number, number][], hue: number, from: 0 | 1) => {
  const h = ((hue % 360) + 360) % 360;
  const to = from === 0 ? 1 : 0;
  for (let i = 1; i < pairs.length; i++) {
    const [a, b] = [pairs[i - 1], pairs[i]];
    if (h <= b[from]) {
      const t = (h - a[from]) / (b[from] - a[from] || 1);
      return a[to] + (b[to] - a[to]) * t;
    }
  }
  return h;
};

/** An RGB hue on the painter's wheel, and back. */
export const wheelOfHue = (hue: number) => between(WHEEL, hue, 0);
export const hueOfWheel = (angle: number) => between(WHEEL, angle, 1);

type Hsb = { h: number; s: number; b: number };

/** A color by its place on the painter's wheel, saturation and brightness (0–100). */
function colorAt({ h, s, b }: Hsb): string {
  const hue = hueOfWheel(h);
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const value = (Math.max(0, Math.min(100, b)) / 100) * 255;
  const c = value * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = value - c;
  const [r, g, bl] =
    hue < 60
      ? [c, x, 0]
      : hue < 120
        ? [x, c, 0]
        : hue < 180
          ? [0, c, x]
          : hue < 240
            ? [0, x, c]
            : hue < 300
              ? [x, 0, c]
              : [c, 0, x];
  return hexOfRgb([r + m, g + m, bl + m]);
}

function hsbOfColor(hex: string): Hsb {
  const [h, s, b] = hsbOf(...rgbOfHex(hex));
  return { h: wheelOfHue(h), s, b };
}

/** A color turned round the wheel by `by` degrees, its saturation and brightness moved. */
const turned = (base: Hsb, by: number, s = 0, b = 0): Hsb => ({
  h: (((base.h + by) % 360) + 360) % 360,
  s: base.s + s,
  b: base.b + b,
});

/** A brightness `by` toward the far end, as the guide moves light colors darker and dark ones lighter. */
const away = (value: number, by: number) =>
  value > 50 ? value - by : value + by;

/**
 * Five colors a harmony rule makes from `base` (#rrggbb), the base among
 * them, in the order Adobe Color shows them.
 */
export function harmonyColors(base: string, rule: HarmonyRule): string[] {
  const c = hsbOfColor(base);
  const sets: Record<HarmonyRule, Hsb[]> = {
    analogous: [
      turned(c, -60, -5, 5),
      turned(c, -30, -5, 9),
      c,
      turned(c, 30, -5, 9),
      turned(c, 60, -5, 5),
    ],
    monochromatic: [
      { ...c, b: away(c.b, 30) },
      { ...c, s: away(c.s, 30) },
      c,
      { ...c, s: away(c.s, 30), b: away(c.b, 30) },
      { ...c, b: away(c.b, 15) },
    ],
    triad: [
      turned(c, 120, 0, -20),
      turned(c, 120),
      c,
      turned(c, 240),
      turned(c, 240, 0, -20),
    ],
    complementary: [
      { ...c, s: away(c.s, 10), b: away(c.b, 30) },
      { ...c, b: away(c.b, 15) },
      c,
      turned(c, 180),
      turned(c, 180, 0, away(c.b, 30) - c.b),
    ],
    'split-complementary': [
      turned(c, 150, 0, -20),
      turned(c, 150),
      c,
      turned(c, 210),
      turned(c, 210, 0, -20),
    ],
    square: [
      turned(c, 90),
      { ...c, b: away(c.b, 20) },
      c,
      turned(c, 180),
      turned(c, 270),
    ],
    compound: [
      turned(c, 30, -10, -10),
      turned(c, 30),
      c,
      turned(c, 165),
      turned(c, 150, -10, -10),
    ],
    shades: [
      { ...c, b: c.b * 0.25 },
      { ...c, b: c.b * 0.5 },
      c,
      { ...c, b: c.b * 0.75 },
      { ...c, b: c.b * 0.85 },
    ],
  };
  return sets[rule].map((color, i) =>
    i === 2 ? base.toLowerCase() : colorAt(color),
  );
}

/**
 * The Color Guide's grid: for each color of a group, `steps` variations
 * each way (`amount` 0–1 how far), the color itself in the middle of its
 * row: tints to shades, warm to cool, or vivid to muted.
 */
export function colorVariations(
  colors: readonly string[],
  kind: Variation,
  steps = 4,
  amount = 0.5,
): string[][] {
  const n = Math.max(1, Math.min(10, Math.round(steps)));
  const k = Math.max(0, Math.min(1, amount));
  return colors.map((hex) => {
    const c = hsbOfColor(hex);
    const [r, g, b] = rgbOfHex(hex);
    const mix = (to: number[], t: number) =>
      hexOfRgb([r + (to[0] - r) * t, g + (to[1] - g) * t, b + (to[2] - b) * t]);
    const each = (side: 1 | -1, i: number) => {
      const t = (k * i) / n;
      switch (kind) {
        case 'tints-shades':
          return mix(side > 0 ? [255, 255, 255] : [0, 0, 0], t);
        case 'warm-cool': {
          // Toward orange, or toward blue, on the painter's wheel.
          const target = side > 0 ? 60 : 240;
          let delta = target - c.h;
          if (delta > 180) delta -= 360;
          if (delta < -180) delta += 360;
          return colorAt({ ...c, h: c.h + delta * t });
        }
        default:
          return colorAt({
            ...c,
            s: side > 0 ? c.s + (100 - c.s) * t : c.s * (1 - t),
          });
      }
    };
    return [
      ...Array.from({ length: n }, (_, i) => each(1, n - i)),
      hex.toLowerCase(),
      ...Array.from({ length: n }, (_, i) => each(-1, i + 1)),
    ];
  });
}
