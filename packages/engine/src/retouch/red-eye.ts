import { boxBlur } from '../core/pixels/box-blur';

/*
 * Photoshop's Red Eye tool and Lightroom's Pet Eye: the red a flash leaves
 * in people's pupils, or the shine (green, yellow, blue or white) it leaves
 * in an animal's, found as round spots in an area (a face, or both eyes)
 * and turned back to a dark pupil. Each spot is a joined patch of strongly
 * red (or, for a pet, bright) pixels about as wide as tall that fills most
 * of its box; it is grown by `pupil`. Red is taken down to the green and
 * blue there, keeping the highlight, then darkened by `darken`; a pet's
 * shine has nothing of the pupil left in it, so it is filled dark, with a
 * catchlight put back when asked. Straight RGBA levels (0–255), changed
 * in place: bytes, or floats that are not rounded (the GPU engine's).
 * Pure.
 */

export type RedEyeSettings = {
  /** 1–100: how far past the spot the fix reaches, % of its size. */
  pupil: number;
  /** 0–100: how dark the pupil turns. */
  darken: number;
  /** A person's red eye (the default), or a pet's eye-shine. */
  kind?: 'red' | 'pet';
  /** A pet's eye: a small light put back high on the pupil's left. */
  catchlight?: boolean;
};

const lightOf = (r: number, g: number, b: number) =>
  0.3 * r + 0.59 * g + 0.11 * b;

/**
 * What a spot takes: a person's red at least `red` levels and `over`
 * times the green and blue's; a pet's shine over a light of at least
 * `shine`; a patch starts at a pixel this much the spot (0–1) and grows
 * over those at least `grow`. What the GPU engine looks for first
 * (`layers/red-eye/gpu.ts`).
 */
export const SPOT_LEAST = {
  red: 70,
  over: 1.6,
  shine: 110,
  start: 0.35,
  grow: 0.2,
} as const;

/** The widest a pupil is, of the picture's short side. */
const PUPIL_MOST = 0.12;

/**
 * How far past the box of a pupil's patch a fix may change pixels, in a
 * picture whose short side is `shortSide`: its reach round its middle,
 * the soft edge's blur and a little more.
 */
const redEyeReach = (shortSide: number) =>
  Math.ceil(shortSide * PUPIL_MOST) + 8;

/**
 * The part of `bounds` a person's red-eye fix needs when every pixel that
 * could be a spot lies in `spots`: those, as far round as a fix reaches
 * (`fixRedEyeIn` on it alone finds and changes the same pixels as on all
 * of `bounds`). `shortSide` is the whole picture's.
 */
export function redEyeReadBox(bounds: Box, spots: Box, shortSide: number): Box {
  const reach = redEyeReach(shortSide);
  const x = Math.max(bounds.x, spots.x - reach);
  const y = Math.max(bounds.y, spots.y - reach);
  return {
    x,
    y,
    width: Math.min(bounds.x + bounds.width, spots.x + spots.width + reach) - x,
    height:
      Math.min(bounds.y + bounds.height, spots.y + spots.height + reach) - y,
  };
}

/**
 * How much a pixel is a pet's eye-shine, 0–1: well over the area's middle
 * light (its fur, its iris), and bright enough to be a flash's.
 */
const shineOf = (middle: number) => (r: number, g: number, b: number) => {
  const light = lightOf(r, g, b);
  const floor = Math.max(SPOT_LEAST.shine, middle + 40);
  return Math.min(1, Math.max(0, (light - floor) / 70));
};

/** How red a pixel is, 0–1: red well over green and blue, and bright enough to be a flash. */
function redness(r: number, g: number, b: number): number {
  const rest = (g + b) / 2;
  if (r < SPOT_LEAST.red || r < rest * SPOT_LEAST.over) return 0;
  return Math.min(1, (r - rest) / Math.max(1, r) / 0.6);
}

type Box = { x: number; y: number; width: number; height: number };

/** RGBA levels, 0–255: bytes, or floats. */
type Levels = Uint8ClampedArray | Float32Array;

/** The whole pixels of `area` (pixels) inside a `width` × `height` picture. */
export function redEyeBounds(width: number, height: number, area: Box): Box {
  const x = Math.max(0, Math.floor(area.x));
  const y = Math.max(0, Math.floor(area.y));
  return {
    x,
    y,
    width: Math.max(0, Math.min(width, Math.ceil(area.x + area.width)) - x),
    height: Math.max(0, Math.min(height, Math.ceil(area.y + area.height)) - y),
  };
}

/** Fixes the red eyes in `area` (pixels); how many it found. */
export function fixRedEye(
  data: Levels,
  width: number,
  height: number,
  area: Box,
  settings: RedEyeSettings,
): number {
  return fixRedEyeIn(
    data,
    width,
    redEyeBounds(width, height, area),
    Math.min(width, height),
    settings,
  );
}

/**
 * Fixes the red eyes in `bounds` (whole pixels) of `data`, rows `width`
 * pixels long; `shortSide` is the whole picture's, which a pupil is
 * small next to. `data` may hold the area alone (`bounds` at 0, 0).
 */
export function fixRedEyeIn(
  data: Levels,
  width: number,
  bounds: Box,
  shortSide: number,
  { pupil, darken, kind = 'red', catchlight = false }: RedEyeSettings,
): number {
  const x0 = bounds.x;
  const y0 = bounds.y;
  const w = bounds.width;
  const h = bounds.height;
  if (w < 2 || h < 2) return 0;
  const pet = kind === 'pet';
  let spotness = redness;
  if (pet) {
    // The area's middle light: what a shine stands out from.
    const lights = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = ((y + y0) * width + x + x0) * 4;
        lights[y * w + x] = lightOf(data[p], data[p + 1], data[p + 2]);
      }
    }
    lights.sort();
    spotness = shineOf(lights[lights.length >> 1]);
  }
  // `red` is how much each pixel is the spot: red, or a pet's shine.
  const red = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = ((y + y0) * width + x + x0) * 4;
      red[y * w + x] = spotness(data[p], data[p + 1], data[p + 2]);
    }
  }
  const pupils: { cx: number; cy: number; reach: number }[] = [];
  // Joined patches of red, kept when round and solid enough to be a pupil.
  const label = new Int32Array(w * h).fill(-1);
  const keep = new Float32Array(w * h);
  const stack: number[] = [];
  let found = 0;
  for (let start = 0; start < w * h; start++) {
    if (red[start] < SPOT_LEAST.start || label[start] >= 0) continue;
    const patch: number[] = [];
    label[start] = start;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop() as number;
      patch.push(p);
      const px = p % w;
      const py = (p - px) / w;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (label[q] >= 0 || red[q] < SPOT_LEAST.grow) continue;
        label[q] = start;
        stack.push(q);
      }
    }
    let minX = w;
    let minY = h;
    let maxX = 0;
    let maxY = 0;
    for (const p of patch) {
      const px = p % w;
      const py = (p - px) / w;
      minX = Math.min(minX, px);
      maxX = Math.max(maxX, px);
      minY = Math.min(minY, py);
      maxY = Math.max(maxY, py);
    }
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const round = Math.max(bw, bh) / Math.min(bw, bh) <= 2;
    const solid = patch.length / (bw * bh) >= 0.45;
    // A pupil is small next to the picture, and more than a speck.
    const sized =
      patch.length >= 6 && Math.max(bw, bh) <= shortSide * PUPIL_MOST;
    if (!round || !solid || !sized) continue;
    found++;
    for (const p of patch) keep[p] = Math.max(red[p], 0.6);
    // Grown to the pupil's soft edge.
    const grow = Math.max(1, (Math.max(bw, bh) * pupil) / 100 / 2);
    const cx = minX + bw / 2;
    const cy = minY + bh / 2;
    const reach = Math.max(bw, bh) / 2 + grow;
    pupils.push({ cx, cy, reach });
    for (
      let y = Math.max(0, Math.floor(cy - reach));
      y < Math.min(h, Math.ceil(cy + reach));
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor(cx - reach));
        x < Math.min(w, Math.ceil(cx + reach));
        x++
      ) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (d > reach) continue;
        const q = y * w + x;
        keep[q] = Math.max(keep[q], red[q] * Math.min(1, (reach - d) / grow));
      }
    }
  }
  if (!found) return 0;
  // A soft edge, never into what isn't red (the glint stays white).
  const soft = Float32Array.from(keep);
  boxBlur(soft, w, h, 0.7, 1);
  const dark = 1 - (darken / 100) * 0.8;
  // A pet's pupil: near black, as dark as asked.
  const black = 48 * (1 - darken / 100);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const q = y * w + x;
      const m =
        Math.min(1, Math.max(keep[q], soft[q])) * Math.min(1, red[q] / 0.15);
      if (m <= 0.01) continue;
      const p = ((y + y0) * width + x + x0) * 4;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      if (pet) {
        data[p] = r + (black - r) * m;
        data[p + 1] = g + (black - g) * m;
        data[p + 2] = b + (black * 1.1 - b) * m;
        continue;
      }
      // The pupil's own light: green and blue, the red taken down to them.
      const rest = ((g + b) / 2) * dark;
      data[p] = r + (rest - r) * m;
      data[p + 1] = g + (g * dark - g) * m;
      data[p + 2] = b + (b * dark - b) * m;
    }
  }
  if (pet && catchlight) {
    // A soft white dot, high on the pupil's left, a fifth of its size.
    for (const { cx, cy, reach } of pupils) {
      const radius = Math.max(1, reach * 0.2);
      const lx = cx - reach * 0.35;
      const ly = cy - reach * 0.35;
      for (
        let y = Math.max(0, Math.floor(ly - radius - 1));
        y < Math.min(h, Math.ceil(ly + radius + 1));
        y++
      ) {
        for (
          let x = Math.max(0, Math.floor(lx - radius - 1));
          x < Math.min(w, Math.ceil(lx + radius + 1));
          x++
        ) {
          const d = Math.hypot(x + 0.5 - lx, y + 0.5 - ly);
          const m = Math.min(1, Math.max(0, radius + 0.5 - d));
          if (m <= 0) continue;
          const p = ((y + y0) * width + x + x0) * 4;
          for (let c = 0; c < 3; c++) data[p + c] += (250 - data[p + c]) * m;
        }
      }
    }
  }
  return found;
}
