// The AI's light. Its colours are design tokens (`--orb-*`, `--mark-*`,
// `--water-*` in the editor's stylesheet), one set for light and one for
// dark; `theme.ts` reads them as numbers for the canvases, and these are the
// sums the drawings do with them. The dark set is the frozen Dots prototype's
// (v8), as the design canvas draws it.

export type Rgb = readonly [number, number, number];

/** The AI's colours in the theme now, as the canvases draw them. */
export type ScenePalette = {
  /**
   * The large orb's and the water's light: lavender, sky, mint, peach
   * (`--orb-1…4`), pastel on dark.
   */
  hues: readonly [Rgb, Rgb, Rgb, Rgb];
  /** The small orb's rim, as the AI's mark: the same four (`--mark-1…4`). */
  marks: readonly [Rgb, Rgb, Rgb, Rgb];
  /** The orb asleep (not connected, its app closed): `--orb-asleep`. */
  asleep: Rgb;
  /** The small orb's face, before the rim's colour mixes in: `--orb-face`. */
  face: Rgb;
  /** The water away from the words, as the board's own dots: `--water-quiet`. */
  quiet: Rgb;
  /**
   * Light that adds up toward white, on dark (`--orb-blend: lighter`); or
   * colour laid over, on light (`source-over`).
   */
  glow: boolean;
  /** How strongly the water lights, 0…2 (1 as drawn): `--water-strength`. */
  water: number;
};

export const WHITE: Rgb = [255, 255, 255];
export const BLACK: Rgb = [0, 0, 0];

/** `a` moved `k` (0…1) of the way to `b`. */
export function mix(a: Rgb, b: Rgb, k: number): Rgb {
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
  ];
}

export const rgba = (c: Rgb, alpha: number) =>
  `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;

/** The hue at `t` (0…1 around the four, wrapping), eased between them. */
export function hueAt(palette: ScenePalette, t: number): Rgb {
  const s = (((t % 1) + 1) % 1) * 4;
  const i = Math.floor(s);
  const f = s - i;
  return mix(
    palette.hues[i % 4] as Rgb,
    palette.hues[(i + 1) % 4] as Rgb,
    f * f * (3 - 2 * f),
  );
}

/** The small orb's rim by angle (degrees): mint, sky, lavender, peach, lavender. */
const RIM: readonly (readonly [number, number])[] = [
  [0, 2],
  [60, 1],
  [150, 0],
  [225, 3],
  [300, 0],
  [360, 2],
];

/** The small orb's rim colour at `deg` (0…360). */
export function rimColor(palette: ScenePalette, deg: number): Rgb {
  for (let i = 1; i < RIM.length; i++) {
    const [d1, h1] = RIM[i] as readonly [number, number];
    if (deg <= d1) {
      const [d0, h0] = RIM[i - 1] as readonly [number, number];
      return mix(
        palette.marks[h0] as Rgb,
        palette.marks[h1] as Rgb,
        (deg - d0) / (d1 - d0),
      );
    }
  }
  return palette.marks[2];
}

/** The glow behind the small orb while it is awake (CSS, from the tokens). */
export const GLOW =
  'radial-gradient(circle, color-mix(in oklab, var(--mark-1) 38%, transparent) 0%, color-mix(in oklab, var(--mark-2) 14%, transparent) 45%, transparent 70%)';
