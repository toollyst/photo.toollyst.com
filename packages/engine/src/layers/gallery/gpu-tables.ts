import { motionSteps } from '../../filters/blurs';

/*
 * The numbers the Filter Gallery's GPU passes read (`gpu.ts`), worked out
 * on the CPU where the 8-bit engine's function decides in doubles: the
 * float at which a rounded value steps (posterize), and
 * where a smear reads each column and row. A pass looks the answer up
 * instead of working out a double, so it decides as the CPU does. Pure.
 */

const scratch = new Float32Array(1);
const bits = new Uint32Array(scratch.buffer);

/** The float next to `v` (a float) toward +∞ (`up`) or −∞. */
export function nextFloat(v: number, up: boolean): number {
  if (v === 0) return up ? 1.401298464324817e-45 : -1.401298464324817e-45;
  scratch[0] = v;
  bits[0] += v > 0 === up ? 1 : -1;
  return scratch[0];
}

/**
 * The smallest float `v` for which `holds(v)`, `holds` false below some
 * float and true from it on, starting near `guess`.
 */
export function firstFloat(holds: (v: number) => boolean, guess: number) {
  let v = Math.fround(guess);
  while (holds(v)) v = nextFloat(v, false);
  while (!holds(v)) v = nextFloat(v, true);
  return v;
}

/** How far past white (and below black) the tables reach, in whites. */
const REACH = 64;

/**
 * Posterize as `filters/gallery.ts` rounds a float (`Math.round(v / step)
 * * step`, the step 255 / (levels − 1), kept as a float): for each step
 * `low + i`, the smallest float that rounds to it or past it, then each
 * step's value. A float under the first or from the last rounds by the
 * formula in floats.
 */
export function posterizeTable(levels: number) {
  const step = 255 / Math.max(1, levels - 1);
  const reach = Math.ceil((REACH * 255) / step);
  const low = -reach;
  const count = reach * 2 + 2;
  const table = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const k = low + i;
    table[i] = firstFloat((v) => Math.round(v / step) >= k, (k - 0.5) * step);
    table[count + i] = k * step;
  }
  return { step, low, count, table };
}

/** The four whole floats (16 bits each) of a double's bits. */
export function doubleParts(value: number): number[] {
  const words = new Uint32Array(new Float64Array([value]).buffer);
  return [
    words[1] >>> 16,
    words[1] & 0xffff,
    words[0] >>> 16,
    words[0] & 0xffff,
  ];
}

/** A part of the way (0–1) as a whole number of 2^-48, cut: three whole floats of 16 bits. */
export function fixedParts(part: number): number[] {
  const whole = Math.floor(part * 2 ** 48);
  return [
    Math.floor(whole / 2 ** 32),
    Math.floor(whole / 2 ** 16) % 65536,
    whole % 65536,
  ];
}

/** Floats a smear tap takes in a column's or row's entry. */
export const TAP = 10;

/**
 * Where each step of a smear along `angle` (`filters/blurs.ts`'s
 * `motionSteps`) reads each column and row, as `sampleInto` reads
 * (`filters/planes.ts`): for every step, its plus copy then its minus,
 * the picture's columns then its rows, `TAP` floats each: the first
 * pixel, the next (edges held), the part of the way to it as a float,
 * that part as a double's four whole floats, and as 2^-48s (`fixedParts`). A step's copy moves
 * every pixel the same way, so its reads are a column's and a row's.
 */
export function smearTable(
  width: number,
  height: number,
  angle: number,
  length: number,
) {
  const steps = motionSteps(angle, length);
  const table = new Float32Array(steps.length * 2 * (width + height) * TAP);
  let at = 0;
  const put = (place: number, size: number) => {
    // `sampleInto`: held to the picture, then the pixel before and after.
    const f = Math.min(size - 1, Math.max(0, place));
    const first = Math.floor(f);
    const part = f - first;
    table.set(
      [
        first,
        Math.min(size - 1, first + 1),
        part,
        ...doubleParts(part),
        ...fixedParts(part),
      ],
      at,
    );
    at += TAP;
  };
  for (const step of steps) {
    for (const move of [step.plus, step.minus]) {
      // `moved` with no turn about (0, 0): x + t, y + t.
      for (let x = 0; x < width; x++) put(0 + 1 * x + 0 + move.t[0], width);
      for (let y = 0; y < height; y++) put(0 + 0 + 1 * y + move.t[1], height);
    }
  }
  return { steps: steps.length, table };
}

/**
 * A texture of `filters/gallery.ts`'s `textureHeight` by its columns and
 * rows, two floats each, the columns first: for the weave (canvas and
 * burlap) each line's cosine and the sign of its half-sine, the weave
 * being 128 + 64 · (cos u − cos v) · the two signs; for brick each
 * column's height in an even and an odd row and each row's own height
 * and whether it is odd, the brick being the lower of its column's and
 * its row's (the height grows with the distance to the mortar, so the
 * lower is the nearer mortar's).
 */
export function textureTable(
  kind: 'canvas' | 'burlap' | 'brick',
  width: number,
  height: number,
  size: number,
) {
  const cell = Math.max(2, size);
  const table = new Float32Array((width + height) * 2);
  if (kind === 'brick') {
    const of = (mortar: number) =>
      mortar < cell * 0.08 ? 0 : 180 + Math.min(75, mortar * 8);
    for (let x = 0; x < width; x++) {
      for (const odd of [0, 1]) {
        const bx = (x + (odd ? cell : 0)) % (cell * 2);
        table[x * 2 + odd] = of(Math.min(bx, cell * 2 - bx));
      }
    }
    for (let y = 0; y < height; y++) {
      const by = y % cell;
      table[(width + y) * 2] = of(Math.min(by, cell - by));
      table[(width + y) * 2 + 1] = Math.floor(y / cell) % 2 ? 1 : 0;
    }
    return table;
  }
  for (let i = 0; i < width + height; i++) {
    const at = i < width ? i : i - width;
    const u = (2 * Math.PI * at) / cell;
    table[i * 2] = Math.cos(u);
    table[i * 2 + 1] = Math.sign(Math.sin(u / 2));
  }
  return table;
}

/**
 * `filters/gallery.ts`'s `bevelHeight` by its columns, then its rows: a
 * tile is the lower of its column's and its row's, as its height grows
 * with the distance to the nearer grout.
 */
export function bevelTable(width: number, height: number, tile: number) {
  const table = new Float32Array(width + height);
  const of = (at: number) => {
    const t = at % tile;
    const edge = Math.min(t, tile - 1 - t);
    return edge < Math.max(1, tile * 0.08) ? 0 : 128 + Math.min(127, edge * 20);
  };
  for (let x = 0; x < width; x++) table[x] = of(x);
  for (let y = 0; y < height; y++) table[width + y] = of(y);
  return table;
}
