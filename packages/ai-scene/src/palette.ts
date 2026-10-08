// The AI's light, as the frozen Dots prototype (v8) and the dock's orb
// draw it. Canvas colours, so data rather than tokens: the screens around
// them use the design tokens.

type Rgb = readonly [number, number, number];

/** Pastel light: lavender, sky, mint, peach. */
export const STOPS: readonly Rgb[] = [
  [204, 190, 255],
  [174, 218, 255],
  [174, 242, 222],
  [255, 207, 178],
];

/** The pastel at `t` (0…1 around the four stops, wrapping): "r,g,b". */
export function pal(t: number): string {
  const wrapped = ((t % 1) + 1) % 1;
  const s = wrapped * 4;
  const i = Math.floor(s);
  const f = s - i;
  const a = STOPS[i % 4] as Rgb;
  const b = STOPS[(i + 1) % 4] as Rgb;
  const e = f * f * (3 - 2 * f);
  return `${Math.round(a[0] + (b[0] - a[0]) * e)},${Math.round(a[1] + (b[1] - a[1]) * e)},${Math.round(a[2] + (b[2] - a[2]) * e)}`;
}

/**
 * Pearl tint: the pastel mixed toward white, so marks read as light rather
 * than paint. A negative mix pushes it deeper, so colour reads on black.
 */
export function pearl(t: number, alpha: number, mix = 0.35): string {
  const [r, g, b] = pal(t)
    .split(',')
    .map(Number)
    .map((v) => Math.round(v + (255 - v) * mix)) as [number, number, number];
  return `rgba(${r},${g},${b},${alpha})`;
}

/** The orb asleep (not connected, its app closed): one cool grey. */
export const ASLEEP: Rgb = [119, 117, 138];

export const asleep = (alpha: number) =>
  `rgba(${ASLEEP[0]},${ASLEEP[1]},${ASLEEP[2]},${alpha})`;

/** The small orb's colours around its rim, by angle in degrees. */
export const RIM_STOPS: readonly (readonly [number, Rgb])[] = [
  [0, [111, 214, 178]],
  [60, [124, 200, 242]],
  [150, [156, 140, 255]],
  [225, [242, 162, 126]],
  [300, [156, 140, 255]],
  [360, [111, 214, 178]],
];

/** The small orb's face, before the rim's colour mixes in. */
export const PALE: Rgb = [185, 183, 200];

/** The rim colour at `deg` (0…360). */
export function rimColor(deg: number): [number, number, number] {
  for (let i = 1; i < RIM_STOPS.length; i++) {
    const [d1, c1] = RIM_STOPS[i] as readonly [number, Rgb];
    if (deg <= d1) {
      const [d0, c0] = RIM_STOPS[i - 1] as readonly [number, Rgb];
      const k = (deg - d0) / (d1 - d0);
      return [
        c0[0] + (c1[0] - c0[0]) * k,
        c0[1] + (c1[1] - c0[1]) * k,
        c0[2] + (c1[2] - c0[2]) * k,
      ];
    }
  }
  const [, first] = RIM_STOPS[0] as readonly [number, Rgb];
  return [first[0], first[1], first[2]];
}

/** The glow behind the small orb while it is awake. */
export const GLOW =
  'radial-gradient(circle, rgba(156,140,255,0.38) 0%, rgba(124,200,242,0.14) 45%, rgba(0,0,0,0) 70%)';

/** The four dots of the AI's mark (the "Start with AI" button, sample badges). */
export const MARK = ['#9C8CFF', '#7CC8F2', '#6FD6B2', '#F2A27E'] as const;
