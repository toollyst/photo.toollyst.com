import { describe, expect, it } from 'vitest';
import { motionSteps, moved } from '../../src/filters/blurs';
import { bevelHeight, textureHeight } from '../../src/filters/gallery';
import { sampleInto } from '../../src/filters/planes';
import {
  bevelTable,
  firstFloat,
  nextFloat,
  posterizeTable,
  smearTable,
  TAP,
  textureTable,
} from '../../src/layers/gallery/gpu-tables';

/*
 * The Filter Gallery's GPU passes look up where the CPU's doubles decide
 * (`gpu-tables.ts`): each table must give what the 8-bit engine's
 * function gives, at and around every step.
 */

let seed = 3;
const random = () => {
  seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
  return seed / 4294967296;
};

describe('the floats next to a float', () => {
  it('step one float at a time, through 0', () => {
    expect(nextFloat(1, true)).toBe(1 + 2 ** -23);
    expect(nextFloat(1, false)).toBe(1 - 2 ** -24);
    expect(nextFloat(-1, true)).toBe(-1 + 2 ** -24);
    expect(nextFloat(0, true)).toBeGreaterThan(0);
    expect(nextFloat(0, false)).toBeLessThan(0);
    expect(firstFloat((v) => v >= 0.1, 0.09999)).toBe(Math.fround(0.1));
  });
});

describe('posterize as the gallery rounds it', () => {
  /** The table's answer, as a pass looks it up. */
  const lookUp = (t: ReturnType<typeof posterizeTable>, v: number) => {
    let i = 0;
    while (i + 1 < t.count && t.table[i + 1] <= v) i++;
    return t.table[t.count + i];
  };
  it('steps where Math.round does, at every threshold and between', () => {
    for (const levels of [2, 3, 4, 6, 8, 14]) {
      const t = posterizeTable(levels);
      const want = (v: number) => Math.fround(Math.round(v / t.step) * t.step);
      const floats: number[] = [];
      for (let i = 1; i < t.count - 1; i += 7) {
        floats.push(t.table[i], nextFloat(t.table[i], false));
      }
      for (let n = 0; n < 2000; n++) {
        floats.push(Math.fround((random() * 3 - 1) * 255));
      }
      for (const v of floats) expect(lookUp(t, v) + 0).toBe(want(v) + 0);
    }
  });
  it('reaches far past white and below black', () => {
    const t = posterizeTable(6);
    expect(t.table[0]).toBeLessThan(-60 * 255);
    expect(t.table[t.count - 1]).toBeGreaterThan(60 * 255);
  });
});

describe("a smear's reads", () => {
  it('read each copy as sampleInto does', () => {
    const width = 37;
    const height = 23;
    const data = new Float32Array(width * height * 4);
    for (let i = 0; i < data.length; i++) data[i] = random() * 255;
    const planes = { width, height, data };
    for (const [angle, length] of [
      [0, 9],
      [90, 9],
      [78.75, 31.5],
      [-45, 4.2],
    ]) {
      const { steps, table } = smearTable(width, height, angle, length);
      const moves = motionSteps(angle, length);
      expect(steps).toBe(moves.length);
      // Each entry's part, also as a whole number of 2^-48 (cut, not rounded).
      const parts: string[] = [];
      for (let e = 0; e < table.length; e += TAP) {
        const [d3, d2, d1, d0, t2, t1, t0] = table.subarray(e + 3, e + 10);
        const words = new Uint32Array([d1 * 65536 + d0, d3 * 65536 + d2]);
        const part = new Float64Array(words.buffer)[0];
        const fixed = t2 * 2 ** 32 + t1 * 2 ** 16 + t0;
        if (
          Math.fround(part) !== table[e + 2] ||
          fixed !== Math.floor(part * 2 ** 48) ||
          Math.max(t2, t1, t0) >= 65536
        ) {
          parts.push(`${e}: ${part} ${fixed}`);
        }
      }
      expect(parts).toEqual([]);
      const want = new Float32Array(4);
      let worst = 0;
      moves.forEach((step, s) => {
        [step.plus, step.minus].forEach((move, sign) => {
          const base = (s * 2 + sign) * (width + height) * TAP;
          for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
              const [ax, ay] = moved(step, move, x, y);
              sampleInto(planes, ax, ay, want, 0);
              const c = base + x * TAP;
              const r = base + (width + y) * TAP;
              const [x0, x1, tx] = table.subarray(c, c + 3);
              const [y0, y1, ty] = table.subarray(r, r + 3);
              const at = (px: number, py: number) => (py * width + px) * 4;
              for (let k = 0; k < 4; k++) {
                const top =
                  data[at(x0, y0) + k] +
                  (data[at(x1, y0) + k] - data[at(x0, y0) + k]) * tx;
                const bottom =
                  data[at(x0, y1) + k] +
                  (data[at(x1, y1) + k] - data[at(x0, y1) + k]) * tx;
                const off = Math.abs(top + (bottom - top) * ty - want[k]);
                worst = Math.max(worst, off);
              }
            }
          }
        });
      });
      expect(worst).toBeLessThan(1e-3);
    }
  });
});

describe("a texture's columns and rows", () => {
  const width = 211;
  const height = 97;
  it('make the canvas weave', () => {
    let worst = 0;
    for (const cell of [2, 7.3, 42, 13]) {
      const want = textureHeight('canvas', width, height, cell);
      const t = textureTable('canvas', width, height, cell);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [cu, su] = t.subarray(x * 2, x * 2 + 2);
          const [cv, sv] = t.subarray((width + y) * 2, (width + y) * 2 + 2);
          const over = su * sv;
          const v = 128 + 64 * (cu * over - cv * over);
          worst = Math.max(worst, Math.abs(v - want[y * width + x]));
        }
      }
    }
    expect(worst).toBeLessThan(1e-4);
  });
  it('lay the bricks, mortar and all, to the bit', () => {
    let wrong = 0;
    for (const cell of [2, 7.3, 42, 13]) {
      const want = textureHeight('brick', width, height, cell);
      const t = textureTable('brick', width, height, cell);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const [row, odd] = t.subarray((width + y) * 2, (width + y) * 2 + 2);
          const across = t[x * 2 + (odd ? 1 : 0)];
          if (Math.min(across, row) !== want[y * width + x]) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
  });
});

describe("tiles' bevel by columns and rows", () => {
  it('is the lower of its column and row, to the bit', () => {
    const width = 157;
    const height = 89;
    let wrong = 0;
    for (const tile of [1, 2.5, 7, 31.5, 40]) {
      const want = bevelHeight(width, height, tile);
      const t = bevelTable(width, height, tile);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (Math.min(t[x], t[width + y]) !== want[y * width + x]) wrong++;
        }
      }
    }
    expect(wrong).toBe(0);
  });
});
