import type { MaskPart, ReadPixels } from '../../../src/selection/edging/plane';

/*
 * Pictures drawn here with their true alpha known: a head of fine hair on
 * four grounds, and shapes with an edge as soft as asked. What a model of
 * 256 cells would say of them is the mask the edge is found again from.
 */

export type Scene = {
  width: number;
  height: number;
  /** How much of each pixel is the thing, 0–1. */
  truth: Float32Array;
  /** Straight RGBA. */
  pixels: Uint8ClampedArray;
};

/** Numbers 0–1 that come the same every time. */
export function numbers(seed: number) {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    let t = s ^ (s >>> 15);
    t = Math.imul(t, 0x2c1b3c6d);
    t ^= t >>> 12;
    return ((t ^ (t >>> 15)) >>> 0) / 4294967296;
  };
}

/** Bell-shaped ones, of a spread of 1. */
const bell = (next: () => number) =>
  Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());

export const HAIR = { width: 1200, height: 900 };
export const GROUNDS = ['bright', 'dark', 'blurred', 'pattern'] as const;
export type Ground = (typeof GROUNDS)[number];

let drawn: Float32Array | null = null;
/** The alpha of a round head with 900 hairs, 1–2.5 px thick and up to 70 px long. */
export function hairAlpha(): Float32Array {
  if (drawn) return drawn;
  const { width, height } = HAIR;
  const next = numbers(7);
  const alpha = new Float32Array(width * height);
  const [cx, cy, r] = [width / 2, height * 0.62, height * 0.3];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inside = r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      alpha[y * width + x] = Math.max(0, Math.min(1, inside + 0.5));
    }
  }
  const line = (x0: number, y0: number, x1: number, y1: number, w: number) => {
    const reach = w / 2 + 1;
    const [dx, dy] = [x1 - x0, y1 - y0];
    const long = dx * dx + dy * dy || 1;
    const top = Math.max(0, Math.floor(Math.min(y0, y1) - reach));
    const bottom = Math.min(height, Math.ceil(Math.max(y0, y1) + reach));
    const left = Math.max(0, Math.floor(Math.min(x0, x1) - reach));
    const right = Math.min(width, Math.ceil(Math.max(x0, x1) + reach));
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const [px, py] = [x + 0.5 - x0, y + 0.5 - y0];
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / long));
        const far = Math.hypot(px - t * dx, py - t * dy);
        const cover = Math.max(0, Math.min(1, w / 2 + 0.5 - far));
        const p = y * width + x;
        if (cover > alpha[p]) alpha[p] = cover;
      }
    }
  };
  for (let k = 0; k < 900; k++) {
    const crown = k < 700;
    const a = crown ? -Math.PI * next() : Math.PI * next();
    let [x, y] = [cx + Math.cos(a) * r * 0.97, cy + Math.sin(a) * r * 0.97];
    const long = crown ? 20 + 50 * next() : 4 + 8 * next();
    const w = 0.8 + 1.7 * next();
    let t = a + bell(next) * 0.25;
    for (let s = 0; s < 12; s++) {
      t += bell(next) * 0.08;
      const [x1, y1] = [
        x + (Math.cos(t) * long) / 12,
        y + (Math.sin(t) * long) / 12,
      ];
      line(x, y, x1, y1, w);
      [x, y] = [x1, y1];
    }
  }
  drawn = alpha;
  return alpha;
}

/** Smooth noise, `cell` px across, 0–`most`. */
function noise(
  next: () => number,
  width: number,
  height: number,
  cell: number,
  most: number,
) {
  const w = Math.ceil(width / cell) + 2;
  const grid = Float32Array.from(
    { length: w * (Math.ceil(height / cell) + 2) },
    () => next() * most,
  );
  return (x: number, y: number) => {
    const [fx, fy] = [x / cell, y / cell];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [fx - i, fy - j];
    const q = j * w + i;
    return (
      (grid[q] * (1 - u) + grid[q + 1] * u) * (1 - v) +
      (grid[q + w] * (1 - u) + grid[q + w + 1] * u) * v
    );
  };
}

/** A scene drawn once for all the tests that read it: none writes on it. */
function kept<A extends (string | number)[]>(draw: (...of: A) => Scene) {
  const drawn = new Map<string, Scene>();
  return (...of: A): Scene => {
    const key = of.join();
    const scene = drawn.get(key) ?? draw(...of);
    drawn.set(key, scene);
    return scene;
  };
}

/** The hair, brown, on a ground. */
export const hair = kept((ground: Ground): Scene => {
  const { width, height } = HAIR;
  const truth = hairAlpha();
  const next = numbers(11 + GROUNDS.indexOf(ground));
  const own = [50, 35, 25].map((most) => noise(next, width, height, 3, most));
  const wide = [
    noise(next, width, height, 150, 170),
    noise(next, width, height, 170, 120),
    noise(next, width, height, 130, 150),
  ];
  const under = (x: number, y: number): [number, number, number] => {
    switch (ground) {
      case 'bright':
        return [225, 230, 238];
      case 'dark':
        return [18, 22, 30];
      case 'blurred':
        return [70 + wide[0](x, y), 110 + wide[1](x, y), 60 + wide[2](x, y)];
      case 'pattern': {
        const square = (Math.floor(x / 14) + Math.floor(y / 14)) % 2;
        return [
          120 + 90 * square,
          140 + 60 * square,
          110 + 80 * (Math.floor(x / 14) % 2),
        ];
      }
    }
  };
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const a = truth[p];
      const back = under(x, y);
      const front = [90 + own[0](x, y), 60 + own[1](x, y), 35 + own[2](x, y)];
      for (let c = 0; c < 3; c++) {
        pixels[p * 4 + c] = a * front[c] + (1 - a) * back[c] + bell(next) * 1.5;
      }
      pixels[p * 4 + 3] = 255;
    }
  }
  return { width, height, truth, pixels };
});

/** Bell-shaped noise whose neighbors are alike, as a camera's is once it is a picture: a spread of 1, one a pixel. */
export function filmGrain(next: () => number, width: number, height: number) {
  const sigma = 0.7;
  const weights = [-3, -2, -1, 0, 1, 2, 3].map((d) =>
    Math.exp((-d * d) / (2 * sigma * sigma)),
  );
  // What is left of a spread of 1, each value being weighed twice over.
  const sum = weights.reduce((all, w) => all + w, 0);
  const spread = weights.reduce((all, w) => all + (w / sum) ** 2, 0);
  let from = Float32Array.from({ length: width * height }, () => bell(next));
  for (const step of [1, width]) {
    const to = new Float32Array(from.length);
    const last = to.length - 1;
    for (let p = 0; p < to.length; p++) {
      let value = 0;
      for (let k = -3, at = p - 3 * step; k <= 3; k++, at += step) {
        value += weights[k + 3] * from[at < 0 ? 0 : at > last ? last : at];
      }
      to[p] = value / sum;
    }
    from = to;
  }
  for (let p = 0; p < from.length; p++) from[p] /= spread;
  return from;
}

/**
 * A round thing with lobes on a ground hardly lighter than it, photographed
 * in the dark: `apart` (0–255) between their colors, `grain` the spread of
 * the noise of each color.
 */
export const faint = kept((apart: number, grain: number): Scene => {
  const [width, height] = [1200, 900];
  const truth = new Float32Array(width * height);
  const pixels = new Uint8ClampedArray(width * height * 4).fill(255);
  const next = numbers(29);
  const noises = [0, 1, 2].map(() => filmGrain(next, width, height));
  const way = [0.7, 0.55, 0.45];
  const long = Math.hypot(...way);
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const t = Math.atan2(y - 460, x - 600);
      const r = 300 * (1 + 0.16 * Math.sin(5 * t) + 0.05 * Math.sin(17 * t));
      const off = r - Math.hypot(x - 600, y - 460);
      const a = Math.max(0, Math.min(1, off / 1.5 + 0.5));
      truth[p] = a;
      for (let c = 0; c < 3; c++) {
        pixels[p * 4 + c] =
          [45, 38, 34][c] + (a * apart * way[c]) / long + grain * noises[c][p];
      }
    }
  }
  return { width, height, truth, pixels };
});

/** What a model that sees 256 cells along the longer side answers: cells all in or all out, smoothly scaled. */
export function inCells(
  truth: ArrayLike<number>,
  width: number,
  height: number,
  cell = Math.max(width, height) / 256,
): Uint8ClampedArray {
  const across = Math.ceil(width / cell);
  const down = Math.ceil(height / cell);
  const sums = new Float64Array(across * down);
  const counts = new Float64Array(across * down);
  for (let y = 0, p = 0; y < height; y++) {
    const row = Math.floor(y / cell) * across;
    for (let x = 0; x < width; x++, p++) {
      const at = row + Math.floor(x / cell);
      sums[at] += truth[p];
      counts[at]++;
    }
  }
  const cells = sums.map((sum, i) => (sum / counts[i] > 0.5 ? 1 : 0));
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const fy = Math.max(0, Math.min(down - 1, (y + 0.5) / cell - 0.5));
    const j = Math.min(down - 2, Math.floor(fy));
    for (let x = 0; x < width; x++) {
      const fx = Math.max(0, Math.min(across - 1, (x + 0.5) / cell - 0.5));
      const i = Math.min(across - 2, Math.floor(fx));
      const [u, v, q] = [fx - i, fy - j, j * across + i];
      out[y * width + x] =
        255 *
        ((cells[q] * (1 - u) + cells[q + 1] * u) * (1 - v) +
          (cells[q + across] * (1 - u) + cells[q + across + 1] * u) * v);
    }
  }
  return out;
}

/** Reads a picture's straight RGBA a box at a time, as the workers hand it over. */
export const readerOf =
  ({ pixels, width }: Pick<Scene, 'pixels' | 'width'>): ReadPixels =>
  (box) => {
    const out = new Uint8ClampedArray(box.width * box.height * 4);
    for (let y = 0; y < box.height; y++) {
      const from = ((box.y + y) * width + box.x) * 4;
      out.set(pixels.subarray(from, from + box.width * 4), y * box.width * 4);
    }
    return out;
  };

/** A mask of a whole picture. */
export const whole = (
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): MaskPart => ({ data, x: 0, y: 0, width, height, of: { width, height } });

/** The part of a mask in a box, on its own. */
export function partOf(
  mask: MaskPart,
  box: { x: number; y: number; width: number; height: number },
): MaskPart {
  const data = new Uint8Array(box.width * box.height);
  for (let y = 0; y < box.height; y++) {
    const from = (box.y + y - mask.y) * mask.width + box.x - mask.x;
    data.set(mask.data.subarray(from, from + box.width), y * box.width);
  }
  return { data, ...box, of: mask.of };
}

/** How many bytes two masks differ in: `toEqual` takes seconds over a million. */
export function unlike(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let many = Math.abs(a.length - b.length);
  for (let i = 0; i < a.length && i < b.length; i++) if (a[i] !== b[i]) many++;
  return many;
}

/** How far a mask is from the truth, on average, over some pixels (0–1). */
export function errorOver(
  mask: ArrayLike<number>,
  truth: ArrayLike<number>,
  over: (p: number) => boolean,
): number {
  let sum = 0;
  let count = 0;
  for (let p = 0; p < truth.length; p++) {
    if (!over(p)) continue;
    sum += Math.abs(mask[p] / 255 - truth[p]);
    count++;
  }
  return sum / count;
}

/** Where a mask read along a line falls through a level (0–255), in pixels from its start. */
export function crossing(
  { data, width }: Pick<MaskPart, 'data' | 'width'>,
  from: { x: number; y: number },
  to: { dx: number; dy: number },
  level: number,
  long: number,
): number {
  const at = (k: number) => {
    const [x, y] = [from.x + to.dx * k, from.y + to.dy * k];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v, q] = [x - i, y - j, j * width + i];
    return (
      (data[q] * (1 - u) + data[q + 1] * u) * (1 - v) +
      (data[q + width] * (1 - u) + data[q + width + 1] * u) * v
    );
  };
  const step = 1 / 16;
  for (let k = step, last = at(0); k <= long; k += step) {
    const now = at(k);
    if (last >= level && now < level) {
      return k - step + (step * (last - level)) / (last - now);
    }
    last = now;
  }
  return Number.NaN;
}

/** How wide an edge read along a line is, from 90 to 10 %, and where it is half. */
export function edgeAlong(
  mask: Pick<MaskPart, 'data' | 'width'>,
  from: { x: number; y: number },
  to: { dx: number; dy: number },
  long: number,
) {
  const at = (level: number) => crossing(mask, from, to, level, long);
  return { half: at(127.5), width: at(25.5) - at(229.5) };
}
