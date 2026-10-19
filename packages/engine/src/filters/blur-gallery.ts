/*
 * Photoshop's Blur Gallery, Tilt-Shift and Iris: sharp in a band (or an
 * ellipse) and blurred more the further from it, as a lens's shallow focus
 * does. How blurred each pixel is (0 sharp, 1 the full strength) comes from
 * a mask; the picture is mixed from copies blurred to a few strengths so
 * the blur grows smoothly. Pure: numbers in, numbers out.
 */

export type FocusZone = {
  /** The middle of the sharp zone, in pixels. */
  cx: number;
  cy: number;
  /** Half the sharp zone's height (a band), or its radius (an ellipse), in pixels. */
  sharp: number;
  /** How far from there the blur takes to reach its full strength, in pixels. */
  fade: number;
  /** The band's way, or the ellipse's turn, in degrees. */
  angle: number;
};

const ease = (t: number) => t * t * (3 - 2 * t);

/** How blurred each pixel of a tilt-shift is: a sharp band along `angle`. */
export function tiltShiftMask(
  width: number,
  height: number,
  zone: FocusZone,
): Float32Array {
  const out = new Float32Array(width * height);
  const rad = (zone.angle * Math.PI) / 180;
  // Distance across the band: along its normal.
  const nx = -Math.sin(rad);
  const ny = Math.cos(rad);
  const fade = Math.max(1e-6, zone.fade);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const across = Math.abs(
        (x + 0.5 - zone.cx) * nx + (y + 0.5 - zone.cy) * ny,
      );
      out[y * width + x] = ease(
        Math.min(1, Math.max(0, (across - zone.sharp) / fade)),
      );
    }
  }
  return out;
}

/**
 * How blurred each pixel of an iris is: sharp in an ellipse `stretch`
 * times as wide as tall (turned by `angle`).
 */
export function irisMask(
  width: number,
  height: number,
  zone: FocusZone,
  stretch: number,
): Float32Array {
  const out = new Float32Array(width * height);
  const rad = (zone.angle * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const wide = Math.sqrt(Math.max(0.01, stretch));
  const fade = Math.max(1e-6, zone.fade);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - zone.cx;
      const dy = y + 0.5 - zone.cy;
      const u = (dx * cos + dy * sin) / wide;
      const v = (-dx * sin + dy * cos) * wide;
      const from = Math.hypot(u, v);
      out[y * width + x] = ease(
        Math.min(1, Math.max(0, (from - zone.sharp) / fade)),
      );
    }
  }
  return out;
}

/**
 * The picture mixed from `levels` (RGBA, the sharp picture first, then
 * blurred more and more, evenly), each pixel between the two copies its
 * mask value falls between.
 */
export function mixByMask(
  levels: readonly Uint8ClampedArray[],
  mask: Float32Array,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(levels[0].length);
  const steps = levels.length - 1;
  for (let p = 0; p < mask.length; p++) {
    const at = Math.min(steps, Math.max(0, mask[p] * steps));
    const lo = Math.min(steps - 1, Math.floor(at));
    const t = at - lo;
    const a = levels[lo];
    const b = levels[lo + 1];
    const q = p * 4;
    for (let c = 0; c < 4; c++)
      out[q + c] = a[q + c] + (b[q + c] - a[q + c]) * t;
  }
  return out;
}
