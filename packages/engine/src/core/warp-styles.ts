/*
 * Ready-made warps, as Photoshop names them (Edit › Transform › Warp and
 * Warp Text): each a smooth map of a box, 0–1 across and down, to where it
 * bends. Pictures sample one into a warp mesh (`warpStyle`, placement.ts);
 * text bends by the map itself, so its letters stay text (`textWarp`).
 * Plain math, defined past the box too: letters reach a little out of it.
 */

export const WARP_STYLES = [
  'arc',
  'arc-lower',
  'arc-upper',
  'arch',
  'bulge',
  'shell-lower',
  'shell-upper',
  'flag',
  'wave',
  'fish',
  'rise',
  'fisheye',
  'inflate',
  'squeeze',
  'twist',
] as const;
export type WarpStyle = (typeof WARP_STYLES)[number];

export type WarpOptions = {
  /** −100 to 100: one side grows and the other shrinks, as in perspective; above 0 the right side. */
  horizontal?: number;
  /** −100 to 100: as `horizontal`, top to bottom; above 0 the bottom. */
  vertical?: number;
  /** The style bends along the box's width (horizontal, the default) or its height. */
  axis?: 'horizontal' | 'vertical';
  /** Width / height of the box, so arcs and twists come out round. */
  aspect?: number;
};

export type WarpMap = (s: number, t: number) => [number, number];

const limit = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** A style bent along the width: (s, t) of a box `aspect` wide and 1 high. */
function styled(style: WarpStyle, k: number, aspect: number): WarpMap {
  return (s, t) => {
    const u = 2 * s - 1;
    const v = 2 * t - 1;
    const across = 1 - u * u;
    switch (style) {
      case 'arc': {
        // Rows on circles about one middle, the middle row as long as the box is wide.
        const sweep = Math.abs(k) * Math.PI;
        if (sweep < 1e-4) return [s, t];
        const radius = aspect / sweep;
        const angle = (s - 0.5) * sweep;
        const out = k > 0 ? 0.5 - t : t - 0.5;
        const r = radius + out;
        const x = aspect / 2 + r * Math.sin(angle);
        const y =
          k > 0
            ? 0.5 + radius - r * Math.cos(angle)
            : 0.5 - radius + r * Math.cos(angle);
        return [x / aspect, y];
      }
      case 'arc-lower':
        return [s, t + k * 0.3 * across * t];
      case 'arc-upper':
        return [s, t - k * 0.3 * across * (1 - t)];
      case 'arch':
        return [s, t - k * 0.3 * across];
      case 'bulge':
        return [s, t + k * 0.25 * across * v];
      case 'shell-lower':
        return [
          0.5 + (s - 0.5) * (1 - 0.4 * k * (1 - t)),
          t + k * 0.3 * across * t,
        ];
      case 'shell-upper':
        return [
          0.5 + (s - 0.5) * (1 - 0.4 * k * t),
          t - k * 0.3 * across * (1 - t),
        ];
      case 'flag':
        return [s, t + k * 0.1 * Math.sin(2 * Math.PI * s)];
      case 'wave':
        return [s, t + k * 0.1 * Math.sin(2 * Math.PI * s + Math.PI * t)];
      case 'fish':
        return [s, t + k * 0.15 * v * Math.sin(2 * Math.PI * s)];
      case 'rise':
        return [s, t - k * 0.2 * Math.sin(Math.PI * (s - 0.5))];
      case 'fisheye': {
        const dx = s - 0.5;
        const dy = t - 0.5;
        const grow = 1 + k * 0.5 * Math.max(0, 1 - 4 * (dx * dx + dy * dy));
        return [0.5 + dx * grow, 0.5 + dy * grow];
      }
      case 'inflate':
        return [s + k * 0.15 * u * (1 - v * v), t + k * 0.15 * v * across];
      case 'squeeze':
        return [s - k * 0.25 * u * (1 - v * v), t];
      case 'twist': {
        // Turned most at the middle, not at all at the corners.
        const dx = (s - 0.5) * aspect;
        const dy = t - 0.5;
        const reach = Math.hypot(aspect / 2, 0.5);
        const near = Math.max(0, 1 - Math.hypot(dx, dy) / reach);
        const angle = k * (Math.PI / 2) * near * near;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        return [
          0.5 + (dx * cos - dy * sin) / aspect,
          0.5 + dx * sin + dy * cos,
        ];
      }
    }
  };
}

/**
 * A ready-made warp as a map of its box: `bend` from −100 to 100 (0 is
 * flat for every style, less than 0 bends the other way), then the
 * perspective-like distortions of `options`.
 */
export function warpMap(
  style: WarpStyle,
  bend: number,
  options: WarpOptions = {},
): WarpMap {
  const k = limit(bend, -100, 100) / 100;
  const h = limit(options.horizontal ?? 0, -100, 100) / 100;
  const v = limit(options.vertical ?? 0, -100, 100) / 100;
  const aspect = options.aspect && options.aspect > 0 ? options.aspect : 1;
  const down = options.axis === 'vertical';
  const bent = styled(style, k, down ? 1 / aspect : aspect);
  return (s, t) => {
    let [x, y] = down ? bent(t, s).reverse() : bent(s, t);
    // One side grows: the other way's size changes along this one.
    if (h) y = 0.5 + (y - 0.5) * (1 + h * (x - 0.5));
    if (v) x = 0.5 + (x - 0.5) * (1 + v * (y - 0.5));
    return [x, y];
  };
}
