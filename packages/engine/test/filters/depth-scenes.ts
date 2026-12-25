import type { DepthMap } from '../../src/selection/depth';

/* Pictures with a depth whose blur is known, for the tests of the blur by depth. */

/** Reads boxes of a picture's RGBA. */
export const boxesOf =
  (data: Uint8ClampedArray, wide: number) =>
  ({
    x,
    y,
    width,
    height,
  }: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => {
    const out = new Uint8ClampedArray(width * height * 4);
    for (let j = 0; j < height; j++) {
      const from = ((y + j) * wide + x) * 4;
      out.set(data.subarray(from, from + width * 4), j * width * 4);
    }
    return out;
  };

/** The most two pictures differ in a channel. */
export function most(a: ArrayLike<number>, b: ArrayLike<number>) {
  let far = 0;
  for (let i = 0; i < a.length; i++) far = Math.max(far, Math.abs(a[i] - b[i]));
  return far;
}

/** Off by more than this, in 255, shows. */
const SHOWS = 3;

/**
 * An even disc on an even wall, the disc nearest and the wall farthest; the
 * map's cells three pixels a side, its edge soft over two as a model's is.
 */
export function disc(color: number, wall: number, size = 3) {
  const cell = 3;
  const [across, down] = [259 * size, 173 * size - (size === 3 ? 1 : 0)];
  const [width, height] = [across * cell, down * cell];
  const round = Math.round(130 * size * (cell / 3));
  const data = new Uint8ClampedArray(width * height * 4);
  const away = (x: number, y: number) =>
    Math.hypot(x - width / 2, y - height / 2) - round;
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p += 4) {
      data.fill(away(x, y) < 0 ? color : wall, p, p + 3);
      data[p + 3] = 255;
    }
  }
  const map: DepthMap = {
    width: across,
    height: down,
    data: new Float32Array(across * down),
  };
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const share = away((x + 0.5) * cell, (y + 0.5) * cell) / (2 * cell) + 0.5;
      map.data[y * across + x] = 100 * Math.min(1, Math.max(0, share));
    }
  }
  /** How many pixels past the disc's edge, out and in, a picture is off by more than shows. */
  const off = (out: Uint8ClampedArray) => {
    let [outside, inside] = [0, 0];
    for (let y = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, p += 4) {
        const d = away(x, y);
        const own = d < 0 ? color : wall;
        if (Math.abs(out[p] - own) <= SHOWS) continue;
        if (d < 0) inside = Math.max(inside, -d);
        else outside = Math.max(outside, d);
      }
    }
    return { outside, inside };
  };
  return { data, width, height, map, off };
}

/** Even noise, `cell` pixels coarse. */
function noise(width: number, height: number, cell: number, seed: number) {
  let r = seed;
  const random = () => {
    r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
    return r / 0x7fffffff;
  };
  const across = Math.ceil(width / cell) + 2;
  const grid = Float32Array.from(
    { length: across * (Math.ceil(height / cell) + 2) },
    random,
  );
  return (x: number, y: number) => {
    const [i, j] = [Math.floor(x / cell), Math.floor(y / cell)];
    const [u, v] = [x / cell - i, y / cell - j];
    const at = j * across + i;
    return (
      (grid[at] * (1 - u) + grid[at + 1] * u) * (1 - v) +
      (grid[at + across] * (1 - u) + grid[at + across + 1] * u) * v
    );
  };
}

/** A patterned floor going away to the horizon under a wall, a disc before it. */
export function floor() {
  const [width, height] = [1536, 1036];
  const horizon = height * 0.4;
  const inDisc = (x: number, y: number) =>
    Math.hypot(x - width / 2, y - height / 2) < height * 0.2;
  const depthAt = (x: number, y: number) =>
    inDisc(x, y)
      ? 40
      : y < horizon
        ? 95
        : 95 - (85 * (y - horizon)) / (height - horizon);
  const [fine, middle, coarse] = [
    noise(width, height, 3, 7),
    noise(width, height, 12, 11),
    noise(width, height, 60, 13),
  ];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p += 4) {
      const v =
        60 +
        110 * (0.35 * fine(x, y) + 0.35 * middle(x, y) + 0.3 * coarse(x, y));
      data.set(inDisc(x, y) ? [200, 170, 150] : [v, v * 1.05, v * 0.7], p);
      data[p + 3] = 255;
    }
  }
  const map: DepthMap = {
    width: 770,
    height: 518,
    data: new Float32Array(770 * 518),
  };
  for (let y = 0; y < 518; y++) {
    for (let x = 0; x < 770; x++) {
      map.data[y * 770 + x] = depthAt(
        ((x + 0.5) * width) / 770,
        ((y + 0.5) * height) / 518,
      );
    }
  }
  /** Down the floor left of the disc: over how many pixels the amount goes from a tenth to nine tenths, and how uneven a row of it is. */
  const along = (amount: Float32Array) => {
    const means: number[] = [];
    let uneven = 0;
    for (let y = Math.round(horizon) + 1; y < height * 0.75; y++) {
      const row = amount.subarray(y * width + 50, y * width + 350);
      const mean = row.reduce((sum, v) => sum + v, 0) / row.length;
      const spread = row.reduce((sum, v) => sum + (v - mean) ** 2, 0);
      means.push(mean);
      uneven = Math.max(uneven, Math.sqrt(spread / row.length));
    }
    const from = means.findIndex((v) => v < 0.9);
    const to = means.findIndex((v) => v < 0.1);
    return { tenToNinety: to - from, uneven };
  };
  return { data, width, height, map, along };
}

/** Sharp to the eye: less of the blur than this. */
const SHARP = 0.12;

/**
 * Dark hair, a strip of skin and a bright wall, hairs a pixel wide crossing
 * the skin. The map, `cell` pixels a cell, knows only the head's outline,
 * and that two cells too far in, as a model often does: on the strip that
 * is left the colors have to say, and a hair's say something else.
 */
export function skin(cell = 6) {
  const [across, down] = [250, 167];
  const [width, height] = [across * cell, down * cell];
  let r = 7;
  const random = () => {
    r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff;
    return r / 0x7fffffff;
  };
  const away = (x: number, y: number) =>
    x - width * (0.62 + 0.04 * Math.sin((y / height) * 9));
  const [hair, face, strand, wall] = [35, 150, 90, 225];
  const light = new Uint8Array(width * height);
  for (let y = 0, p = 0; y < height; y++) {
    for (let x = 0; x < width; x++, p++) {
      const d = away(x, y);
      light[p] = d >= 0 ? wall : d < -20 * cell ? hair : face;
    }
  }
  for (let k = 0; k < height / 5; k++) {
    let y = random() * height;
    let slope = (random() - 0.5) * 1.4;
    for (let x = Math.round(width * 0.58) - 140; away(x, y) < 0; x += 0.25) {
      y += slope * 0.25;
      slope += (random() - 0.5) * 0.04;
      const p = Math.round(y) * width + Math.round(x);
      if (light[p] === face) light[p] = strand;
    }
  }
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [p, v] of light.entries()) {
    data.set(v === wall ? [v, v, v] : [v, v * 0.85, v * 0.75], p * 4);
    data[p * 4 + 3] = 255;
  }
  const map: DepthMap = {
    width: across,
    height: down,
    data: new Float32Array(across * down),
  };
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const share = away((x + 0.5) * cell, (y + 0.5) * cell) / (2 * cell) + 1.5;
      map.data[y * across + x] = 10 + 90 * Math.min(1, Math.max(0, share));
    }
  }
  /** Pixels sharp where most of the 5 × 5 round them is not, or the other way: a torn edge, specks. */
  const torn = (amount: Float32Array) => {
    let many = 0;
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        let round = 0;
        for (let j = -2; j <= 2; j++) {
          for (let i = -2; i <= 2; i++) {
            if (amount[(y + j) * width + x + i] < SHARP) round++;
          }
        }
        const own = amount[y * width + x] < SHARP;
        if (own ? round <= 9 : round >= 16) many++;
      }
    }
    return many;
  };
  return { data, width, height, map, torn };
}

/** Small lights in the dark. */
export function lights() {
  const [width, height] = [120, 90];
  const data = new Uint8ClampedArray(width * height * 4).fill(20);
  for (let p = 3; p < data.length; p += 4) data[p] = 255;
  const at = { x: 40, y: 40 };
  for (const { x, y, r } of [
    { ...at, r: 3 },
    { x: 85, y: 55, r: 2 },
  ]) {
    for (let j = -r; j <= r; j++) {
      for (let i = -r; i <= r; i++) {
        data.fill(
          250,
          ((y + j) * width + x + i) * 4,
          ((y + j) * width + x + i) * 4 + 3,
        );
      }
    }
  }
  return { data, width, height, at };
}

/** A square of half-clear color on nothing, solid in its middle. */
export function seeThrough() {
  const [width, height] = [96, 72];
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 16; y < 56; y++) {
    for (let x = 20; x < 76; x++) {
      const solid = x > 40 && x < 56 && y > 28 && y < 44;
      data.set([200, 90, 60, solid ? 255 : 128], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
