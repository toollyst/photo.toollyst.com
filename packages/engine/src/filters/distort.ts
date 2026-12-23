/*
 * Photoshop's Distort filters: spherize, pinch, twirl, wave, ripple,
 * zigzag and polar coordinates. Each says, for a pixel of the result,
 * where in the picture to read it (an inverse map); the picture is read
 * there with bilinear sampling. Round filters work in the ellipse the
 * picture's edges touch and leave the corners; moved off the middle, the
 * ellipse keeps its size and reads the edge pixels where it leaves the
 * picture. Sizes are shares of the picture, so previews match. Pure, on premultiplied float planes.
 */

import { type Planes, sampleInto } from './planes';

export type DistortMethod =
  | 'spherize'
  | 'pinch'
  | 'twirl'
  | 'wave'
  | 'ripple'
  | 'zigzag'
  | 'polar'
  | 'rectangular';

export type DistortSettings = {
  method: DistortMethod;
  /** −100–100: spherize (out +, in −), pinch (in +, out −), zigzag. */
  amount: number;
  /** Twirl: degrees, −999–999. */
  angle: number;
  /** Wave, ripple, zigzag: waves across the picture. */
  waves: number;
  /** Wave, ripple: how far pixels move, a share of the short side (%). */
  height: number;
  /** What all but wave and ripple work round, % of each side: 50 when none. */
  centerX?: number;
  centerY?: number;
};

/**
 * Twice the center's place along a side of `size` pixels, a whole number,
 * so both engines hold it alike, to half a pixel (`size` in the middle).
 */
export const twiceCenter = (size: number, percent = 50) =>
  Math.round((2 * size * percent) / 100);

const HALF_PI = Math.PI / 2;

/** Where to read the result's (x, y), or null to keep the pixel. */
type InverseMap = (x: number, y: number) => [number, number] | null;

function mapOf(
  width: number,
  height: number,
  settings: DistortSettings,
): InverseMap {
  const cx = (twiceCenter(width, settings.centerX) - 1) / 2;
  const cy = (twiceCenter(height, settings.centerY) - 1) / 2;
  const rx = width / 2;
  const ry = height / 2;
  const short = Math.min(width, height);
  const a = Math.max(-100, Math.min(100, settings.amount)) / 100;
  /** Inside the ellipse: a new radius (0–1) for the old one. */
  const radial =
    (warp: (r: number) => number): InverseMap =>
    (x, y) => {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      const r = Math.hypot(nx, ny);
      if (r >= 1 || r === 0) return null;
      const k = warp(r) / r;
      return [cx + nx * k * rx, cy + ny * k * ry];
    };
  switch (settings.method) {
    case 'spherize':
      // Out: the middle swells (read nearer the center), as on a ball.
      return radial((r) =>
        a >= 0
          ? r + (Math.asin(r) / HALF_PI - r) * a
          : r + (Math.sin(r * HALF_PI) - r) * -a,
      );
    case 'pinch':
      return radial((r) => r ** (1 - a * 0.6));
    case 'twirl': {
      const turn = (settings.angle * Math.PI) / 180;
      return (x, y) => {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const r = Math.hypot(nx, ny);
        if (r >= 1) return null;
        // Most at the middle, none at the edge.
        const t = turn * (1 - r) ** 2;
        const cos = Math.cos(t);
        const sin = Math.sin(t);
        return [
          cx + (nx * cos - ny * sin) * rx,
          cy + (nx * sin + ny * cos) * ry,
        ];
      };
    }
    case 'wave':
    case 'ripple': {
      const length = short / Math.max(0.5, settings.waves);
      const lift = (short * settings.height) / 100;
      const ripple = settings.method === 'ripple';
      return (x, y) => {
        const u = (2 * Math.PI * y) / length;
        const v = (2 * Math.PI * x) / length;
        // A ripple wobbles: a second, quicker wave on the first.
        const dx = Math.sin(u) + (ripple ? 0.4 * Math.sin(2.7 * u + 1.3) : 0);
        const dy = Math.sin(v) + (ripple ? 0.4 * Math.sin(2.3 * v + 0.7) : 0);
        return [x + lift * dx, y + lift * dy];
      };
    }
    case 'zigzag': {
      const ridges = Math.max(1, settings.waves);
      return radial((r) => {
        const pushed =
          r + a * 0.08 * Math.sin(2 * Math.PI * ridges * r) * (1 - r);
        return Math.max(0, Math.min(0.999, pushed));
      });
    }
    case 'polar':
      // Rectangular to polar: the top edge becomes the middle, the picture
      // wraps round it, left and right edges meeting at the top.
      return (x, y) => {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const r = Math.hypot(nx, ny);
        let angle = Math.atan2(nx, -ny);
        if (angle < 0) angle += 2 * Math.PI;
        return [(angle / (2 * Math.PI)) * (width - 1), r * (height - 1)];
      };
    case 'rectangular':
      // Polar to rectangular: the way back.
      return (x, y) => {
        const angle = (x / (width - 1)) * 2 * Math.PI;
        const r = y / (height - 1);
        return [cx + Math.sin(angle) * r * rx, cy - Math.cos(angle) * r * ry];
      };
  }
}

/**
 * Where each pixel of a `width` × `height` picture reads it, as `distort`
 * reads: x, y pairs row by row (pixels, centers at whole numbers), `keep`
 * as the x where a pixel stays as it is.
 */
export function distortMap(
  width: number,
  height: number,
  settings: DistortSettings,
  keep: number,
): Float32Array {
  const map = mapOf(width, height, settings);
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = map(x, y);
      const o = (y * width + x) * 2;
      out[o] = from ? from[0] : keep;
      out[o + 1] = from ? from[1] : 0;
    }
  }
  return out;
}

export function distort(planes: Planes, settings: DistortSettings): Planes {
  const { width, height } = planes;
  const map = mapOf(width, height, settings);
  const out = Float32Array.from(planes.data);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = map(x, y);
      if (from) sampleInto(planes, from[0], from[1], out, (y * width + x) * 4);
    }
  }
  return { width, height, data: out };
}
