import type { FieldPin } from '../core/place/pins';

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

/** Pin-pixels past which a Field Blur's mask takes about half a second or more. */
const SLOW_FIELD = 3e8;

/** Whether a Field Blur of `pins` over `width` × `height` takes long enough to say so. */
export const fieldIsSlow = (
  width: number,
  height: number,
  pins: readonly unknown[],
) => width * height * pins.length > SLOW_FIELD;

/**
 * How blurred each pixel of a Field Blur is: between the pins, each pin's
 * blur weighed by how near it is (by the inverse square of the distance,
 * so the blur passes smoothly from pin to pin and is each pin's own at
 * it). No pins: all sharp. Every pin weighs on every pixel, so it is pins
 * × pixels; each pin's height off a row is worked out once a row.
 */
export function fieldMask(
  width: number,
  height: number,
  pins: readonly FieldPin[],
): Float32Array {
  const out = new Float32Array(width * height);
  const count = pins.length;
  if (!count) return out;
  const short = Math.min(width, height);
  const px = Float64Array.from(pins, (pin) => pin.x * width);
  const py = Float64Array.from(pins, (pin) => pin.y * height);
  const amount = Float64Array.from(pins, (pin) => pin.blur / 100);
  // Under a pixel of a tenth of the short side counts as on it.
  const near = (short * 0.002) ** 2;
  const dy2 = new Float64Array(count);
  for (let y = 0; y < height; y++) {
    for (let k = 0; k < count; k++) dy2[k] = (y + 0.5 - py[k]) ** 2;
    for (let x = 0; x < width; x++) {
      const cx = x + 0.5;
      let sum = 0;
      let weights = 0;
      for (let k = 0; k < count; k++) {
        const dx = cx - px[k];
        const d = dx * dx + dy2[k];
        const w = 1 / Math.max(near, d);
        sum += amount[k] * w;
        weights += w;
      }
      out[y * width + x] = sum / weights;
    }
  }
  return out;
}

/** Depth 0–100 on a grid over the picture (a depth model's map, `render/depth`). */
export type DepthGrid = { width: number; height: number; data: Float32Array };

/** How blurred what is at a depth is: not within `range` of `focus`, all of it `fade` further. */
export function depthShare(
  depth: number,
  focus: number,
  range: number,
  fade: number,
): number {
  const off = Math.abs(depth - focus) - range;
  return off <= 0 ? 0 : ease(Math.min(1, off / Math.max(1e-6, fade)));
}

/**
 * How blurred each pixel of a Lens Blur by depth is (Photoshop's Lens Blur
 * with a depth map): sharp within `range` of the `focus` depth (0 nearest,
 * 100 farthest), blurred more the further past it, fully `fade` further.
 * The map is read smoothly between its cells.
 */
export function depthBlurMask(
  depth: DepthGrid,
  width: number,
  height: number,
  { focus, range, fade }: { focus: number; range: number; fade: number },
): Float32Array {
  const out = new Float32Array(width * height);
  const sx = depth.width / width;
  const sy = depth.height / height;
  const at = (x: number, y: number) =>
    depth.data[
      Math.min(depth.height - 1, Math.max(0, y)) * depth.width +
        Math.min(depth.width - 1, Math.max(0, x))
    ];
  for (let y = 0; y < height; y++) {
    const fy = (y + 0.5) * sy - 0.5;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = (x + 0.5) * sx - 0.5;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const d =
        (at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx) * (1 - ty) +
        (at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx) * ty;
      out[y * width + x] = depthShare(d, focus, range, fade);
    }
  }
  return out;
}
