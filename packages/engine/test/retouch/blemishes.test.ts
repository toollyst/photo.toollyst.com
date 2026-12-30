import { describe, expect, it } from 'vitest';

import { blemishesAt, findBlemishes } from '../../src/retouch/blemishes';

/** Skin as light leaves it: how much of red, green and blue comes back, from pale to dark. */
const SKINS = {
  pale: [0.92, 0.75, 0.66],
  fair: [0.86, 0.66, 0.54],
  olive: [0.74, 0.54, 0.4],
  brown: [0.55, 0.37, 0.27],
  dark: [0.33, 0.21, 0.16],
} as const;

/** What a mark takes of red, green and blue where it is thickest, in natural logs: blood, and pigment. */
const BLOOD = [0.04, 0.3, 0.26];
const PIGMENT = [0.32, 0.5, 0.62];

const SIDE = 320;
const FACE = 800;

type Mark = { x: number; y: number; r: number; takes: readonly number[] };

/** A patch of skin with grain, light falling off across it, and marks on it. */
function skin(
  tone: readonly number[],
  marks: readonly Mark[],
  { grain = 0.012, hairs = 0 } = {},
) {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const data = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const light = 1 - 0.35 * (x / SIDE);
      const noise = (random() + random() + random() - 1.5) * 2 * grain;
      for (let c = 0; c < 3; c++) {
        let takes = 0;
        for (const mark of marks) {
          const far = Math.hypot(x - mark.x, y - mark.y) / mark.r;
          takes += mark.takes[c] * Math.exp(-(far ** 4));
        }
        for (let hair = 0; hair < hairs; hair++) {
          const line = Math.abs(x * 0.6 - y + 40 + hair * 45);
          if (line < 1.6) takes += 0.9;
        }
        data[(y * SIDE + x) * 4 + c] =
          255 * tone[c] * light * Math.exp(-takes) * (1 + noise);
      }
      data[(y * SIDE + x) * 4 + 3] = 255;
    }
  }
  return data;
}

const look = (data: Uint8ClampedArray, mask?: Float32Array) =>
  findBlemishes(data, {
    width: SIDE,
    height: SIDE,
    mask: mask ?? new Float32Array(SIDE * SIDE).fill(1),
    face: FACE,
  });

const PIMPLES: Mark[] = [
  { x: 60, y: 70, r: 6, takes: BLOOD },
  { x: 200, y: 90, r: 9, takes: BLOOD },
  { x: 140, y: 230, r: 7, takes: BLOOD },
];
const MOLES: Mark[] = [
  { x: 260, y: 200, r: 5, takes: PIGMENT },
  { x: 90, y: 160, r: 6, takes: PIGMENT },
];

describe('the marks on a face’s skin', () => {
  it.each(Object.entries(SKINS))(
    'finds pimples and moles and tells them apart on %s skin',
    (_, tone) => {
      const found = blemishesAt(look(skin(tone, [...PIMPLES, ...MOLES])), 60);
      expect(found).toHaveLength(5);
      for (const [marks, kind] of [
        [PIMPLES, 'sore'],
        [MOLES, 'mole'],
      ] as const) {
        for (const { x, y, r } of marks) {
          const its = found.find((f) => Math.hypot(f.x - x, f.y - y) < 3);
          expect(its?.kind).toBe(kind);
          // As wide as it is, about.
          expect(its?.size).toBeGreaterThan(r * 0.8);
          expect(its?.size).toBeLessThan(r * 4);
        }
      }
    },
  );

  it('finds nothing in the grain of clear skin, whatever its light', () => {
    for (const tone of Object.values(SKINS)) {
      for (const grain of [0.01, 0.03, 0.06]) {
        expect(look(skin(tone, [], { grain }))).toEqual([]);
      }
    }
  });

  it('leaves hairs across the skin', () => {
    expect(look(skin(SKINS.fair, [], { hairs: 5 }))).toEqual([]);
  });

  it('looks at skin alone', () => {
    const mask = new Float32Array(SIDE * SIDE).fill(1);
    for (let y = 0; y < SIDE; y++) mask.fill(0, y * SIDE, y * SIDE + 110);
    const found = look(skin(SKINS.fair, PIMPLES), mask);
    expect(found.map(({ x }) => Math.round(x / 10)).sort()).toEqual([14, 20]);
  });

  it('shows fainter ones the higher the sensitivity', () => {
    const faint = PIMPLES.map((mark, i) => ({
      ...mark,
      takes: BLOOD.map((v) => v / (i + 1)),
    }));
    const all = look(skin(SKINS.fair, faint, { grain: 0.006 }));
    const counts = [0, 50, 100].map((at) => blemishesAt(all, at).length);
    expect(counts[2]).toBe(3);
    expect(counts[0]).toBeLessThan(counts[2]);
    expect(counts).toEqual([...counts].sort());
  });

  it('takes the small red ones on a face of freckles for freckles', () => {
    const freckles: Mark[] = Array.from({ length: 16 }, (_, i) => ({
      x: 40 + (i % 4) * 75,
      y: 40 + Math.floor(i / 4) * 75,
      r: 4,
      takes: i % 8 === 3 ? BLOOD : PIGMENT,
    }));
    const found = blemishesAt(look(skin(SKINS.fair, freckles)), 80);
    expect(found.length).toBeGreaterThan(13);
    expect(found.every(({ kind }) => kind === 'mole')).toBe(true);
  });
});
