import { describe, expect, it } from 'vitest';

import {
  eyesOf,
  findPupils,
  fixRedEye,
  fixRedEyeIn,
  markOf,
  middleLight,
  paintEyes,
  spotMarks,
} from '../../src/retouch/red-eye';
import * as before from './red-eye-oracle';

type Bounds = { x: number; y: number; width: number; height: number };
type Spot = [cx: number, cy: number, radius: number, color?: number[]];

/** A small random stream. */
const randomOf = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return (state >> 7) / 2 ** 24;
  };
};

/** Levels of noisy skin (or fur) with spots, a glint in each, and a band below of one color. */
function noisy(
  width: number,
  height: number,
  spots: Spot[],
  {
    ground = [220, 170, 140],
    spot = [190, 35, 40],
    band = [205, 25, 30],
    seed = 3,
  } = {},
) {
  const data = new Float32Array(width * height * 4);
  const random = randomOf(seed);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const n = (random() - 0.5) * 6;
      let rgb = ground.map((v) => v + n);
      for (const [cx, cy, r, color = spot] of spots) {
        const d = Math.hypot(x - cx, y - cy);
        if (d < r) rgb = [color[0] + n * 3, color[1] + n, color[2] + n];
        if (r > 5 && d < r / 4) rgb = [250, 250, 250];
      }
      if (y > height * 0.9) rgb = [band[0] + n, band[1], band[2]];
      data.set([...rgb, 255], (y * width + x) * 4);
    }
  }
  return data;
}

/** The pixels of `box` (its corner from the area's) out of a picture, rows of `width`. */
function cut(data: Float32Array, width: number, box: Bounds, area: Bounds) {
  const part = new Float32Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) {
    const row = ((area.y + box.y + y) * width + area.x + box.x) * 4;
    part.set(data.subarray(row, row + box.width * 4), y * box.width * 4);
  }
  return part;
}

/** Pictures with every kind of spot the finding has to take or leave. */
const PICTURES: Record<string, Spot[]> = {
  'two eyes': [
    [120, 110, 7],
    [200, 112, 7],
  ],
  'at the area’s edges, and as wide as one may be': [
    [22, 40, 6],
    [394, 150, 5],
    [300, 150, 16],
    [300, 259, 8],
  ],
  'touching, one in another’s edge, and one on another': [
    [100, 100, 9],
    [117, 104, 6],
    [128, 121, 7],
    [250, 100, 12],
    [250, 118, 4],
  ],
  none: [],
  'dots all over': Array.from({ length: 400 }, (_, i): Spot => {
    const random = randomOf(i + 1);
    return [random() * 420, random() * 300, 1 + random() * 3];
  }),
};
const PET = {
  ground: [110, 80, 60],
  spot: [180, 250, 170],
  band: [245, 245, 240],
};

describe('red eyes found and painted apart', () => {
  const [width, height] = [420, 300];
  const area = { x: 15, y: 20, width: 380, height: 240 };
  const sizes = [30, 100];

  for (const kind of ['red', 'pet'] as const) {
    it.each(Object.entries(PICTURES))(
      `change what one walk did (${kind}): %s`,
      (name, spots) => {
        const source = noisy(width, height, spots, kind === 'pet' ? PET : {});
        for (const pupil of sizes) {
          const settings = { pupil, darken: 70, kind, catchlight: pupil > 50 };
          for (const levels of [source, Uint8ClampedArray.from(source)]) {
            const was = levels.slice();
            const { found, pupils } = before.fixRedEyeIn(
              was,
              width,
              area,
              height,
              settings,
            );
            const now = levels.slice();
            expect(fixRedEyeIn(now, width, area, height, settings)).toBe(found);
            if (name === 'none') expect(found).toBe(0);
            else expect(found).toBeGreaterThan(1);
            let apart = 0;
            for (let i = 0; i < now.length; i++) if (now[i] !== was[i]) apart++;
            expect(apart).toBe(0);
            // The same pupils, in the order they were found.
            const middle =
              kind === 'pet' ? middleLight(levels, width, area) : 0;
            const marks = spotMarks(levels, width, area, markOf(kind, middle));
            expect(
              findPupils(marks, height, settings).map(({ cx, cy, reach }) => ({
                cx,
                cy,
                reach,
              })),
            ).toEqual(pupils);
          }
        }
      },
    );

    it(`read no more than the boxes round them (${kind})`, () => {
      for (const spots of Object.values(PICTURES)) {
        const source = noisy(width, height, spots, kind === 'pet' ? PET : {});
        const settings = { pupil: 100, darken: 70, kind, catchlight: true };
        const whole = Float32Array.from(source);
        const found = fixRedEyeIn(whole, width, area, height, settings);
        const middle = kind === 'pet' ? middleLight(source, width, area) : 0;
        // Marked in a box round the spots alone, as the GPU marks them.
        const box = { x: 3, y: 2, width: 375, height: 236 };
        const marks = {
          ...spotMarks(
            source,
            width,
            { ...box, x: area.x + box.x, y: area.y + box.y },
            markOf(kind, middle),
          ),
          x: box.x,
          y: box.y,
        };
        const all = spotMarks(source, width, area, markOf(kind, middle));
        const pupils = findPupils(all, height, settings);
        expect(pupils).toHaveLength(found);
        if (spots.length === 2)
          expect(findPupils(marks, height, settings)).toEqual(pupils);
        // Each box painted on its own pixels, and put back.
        const put = Float32Array.from(source);
        let taken = 0;
        const boxes = eyesOf(pupils, area.width, area.height);
        for (const eyes of boxes) {
          const part = cut(source, width, eyes.box, area);
          paintEyes(
            part,
            eyes.box.width,
            [-eyes.box.x, -eyes.box.y],
            eyes,
            middle,
            settings,
          );
          for (let y = 0; y < eyes.box.height; y++) {
            const row =
              ((area.y + eyes.box.y + y) * width + area.x + eyes.box.x) * 4;
            put.set(
              part.subarray(
                y * eyes.box.width * 4,
                (y + 1) * eyes.box.width * 4,
              ),
              row,
            );
          }
          taken += eyes.box.width * eyes.box.height;
        }
        let apart = 0;
        for (let i = 0; i < put.length; i++) if (put[i] !== whole[i]) apart++;
        expect(apart).toBe(0);
        // No two meet: together no more than the area.
        expect(taken).toBeLessThanOrEqual(area.width * area.height);
        if (spots.length === 2) expect(taken).toBeLessThan(5000);
      }
    });
  }

  it('is nothing in an area a pixel wide', () => {
    const source = noisy(width, height, PICTURES['two eyes']);
    const settings = { pupil: 50, darken: 50 };
    for (const size of [
      { width: 1, height: 40 },
      { width: 40, height: 1 },
      { width: 0, height: 0 },
    ]) {
      expect(
        fixRedEyeIn(
          source,
          width,
          { x: 115, y: 105, ...size },
          height,
          settings,
        ),
      ).toBe(0);
    }
  });
});

describe('patches joined by their rows', () => {
  /** Marks drawn as text: `#` starts a patch, `+` grows one. */
  const drawn = (rows: string[]) => {
    const [width, height] = [rows[0].length, rows.length];
    const stride = Math.ceil(width / 16);
    const words = new Uint32Array(stride * height);
    rows.forEach((row, y) => {
      [...row].forEach((c, x) => {
        const mark = c === '#' ? 2 : c === '+' ? 1 : 0;
        words[y * stride + (x >> 4)] |= mark << ((x & 15) * 2);
      });
    });
    return { x: 0, y: 0, width, height, words, stride };
  };
  const found = (rows: string[]) =>
    findPupils(drawn(rows), 200, { pupil: 50 }).map(({ cx, cy, runs }) => [
      cx,
      cy,
      runs.length / 3,
    ]);

  it('joins arms that meet lower down, and across a word’s edge', () => {
    const blank = '.'.repeat(12);
    expect(
      found([
        `${blank}##..##..${blank}`,
        `${blank}##..##..${blank}`,
        `${blank}######..${blank}`,
        `${blank}++++++..${blank}`,
      ]),
    ).toEqual([[15, 2, 6]]);
  });

  it('takes none with no pixel that starts one, nor two touching at a corner', () => {
    expect(found(['++++....', '++++....', '++++....'])).toEqual([]);
    expect(
      found([
        '###.....',
        '###.....',
        '###.....',
        '...###..',
        '...###..',
        '...###..',
      ]),
    ).toEqual([
      [1.5, 1.5, 3],
      [4.5, 4.5, 3],
    ]);
  });

  it('orders them by the pixel that starts each', () => {
    // The left one begins higher, but grows there: its start comes later.
    expect(
      found(['+++......', '+++..###.', '+##..###.', '.....###.']).map(
        ([cx]) => cx,
      ),
    ).toEqual([6.5, 1.5]);
  });

  it('leaves the long, the thin, the specks and the hollow', () => {
    expect(found(['#############'])).toEqual([]);
    expect(found(['##', '##'])).toEqual([]);
    const ring = Array.from({ length: 9 }, (_, y) =>
      y % 8 ? '#.......#' : '#'.repeat(9),
    );
    expect(found(ring)).toEqual([]);
    const large = Array.from({ length: 30 }, () => '#'.repeat(30));
    expect(findPupils(drawn(large), 200, { pupil: 50 })).toEqual([]);
    expect(findPupils(drawn(large), 250, { pupil: 50 })).toHaveLength(1);
  });
});

const S = 80;

/** Skin with two red pupils, each with a white glint, and a red scarf below. */
function face() {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let rgb = [220, 170, 140];
      for (const cx of [25, 55]) {
        const d = Math.hypot(x - cx, y - 30);
        if (d < 5) rgb = [200, 30, 35];
        if (d < 1.2) rgb = [255, 255, 255];
      }
      if (y > 65) rgb = [210, 20, 30];
      data.set([...rgb, 255], (y * S + x) * 4);
    }
  }
  return data;
}

const at = (data: Uint8ClampedArray, x: number, y: number) =>
  Array.from(data.slice((y * S + x) * 4, (y * S + x) * 4 + 3));

describe('red eye', () => {
  it('darkens red pupils, keeps the glint, and leaves red outside the area', () => {
    const data = face();
    const found = fixRedEye(
      data,
      S,
      S,
      { x: 10, y: 15, width: 60, height: 30 },
      { pupil: 50, darken: 50 },
    );
    expect(found).toBe(2);
    const [r, g, b] = at(data, 23, 31);
    expect(r).toBeLessThan(60);
    expect(Math.abs(r - (g + b) / 2)).toBeLessThan(15);
    expect(at(data, 25, 30)).toEqual([255, 255, 255]);
    expect(at(data, 40, 30)).toEqual([220, 170, 140]);
    expect(at(data, 40, 70)).toEqual([210, 20, 30]);
  });

  it('leaves a big red patch, which is no pupil', () => {
    const data = face();
    // The whole picture: the scarf is wide and flat, not round.
    expect(
      fixRedEye(
        data,
        S,
        S,
        { x: 0, y: 0, width: S, height: S },
        { pupil: 50, darken: 50 },
      ),
    ).toBe(2);
    expect(at(data, 40, 75)).toEqual([210, 20, 30]);
  });

  it('fills a pet’s green eye-shine dark, a catchlight put back', () => {
    // Brown fur, two green shines, a white blaze too big to be a pupil.
    const data = new Uint8ClampedArray(S * S * 4);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let rgb = [120, 80, 50];
        for (const cx of [25, 55]) {
          if (Math.hypot(x - cx, y - 30) < 5) rgb = [140, 255, 160];
        }
        if (y > 60) rgb = [245, 245, 240];
        data.set([...rgb, 255], (y * S + x) * 4);
      }
    }
    const found = fixRedEye(
      data,
      S,
      S,
      { x: 0, y: 0, width: S, height: S },
      { pupil: 50, darken: 80, kind: 'pet', catchlight: true },
    );
    expect(found).toBe(2);
    // Dark where it shone, the fur and the blaze as they were.
    const [r, g, b] = at(data, 27, 31);
    expect(Math.max(r, g, b)).toBeLessThan(30);
    expect(at(data, 40, 30)).toEqual([120, 80, 50]);
    expect(at(data, 40, 70)).toEqual([245, 245, 240]);
    // The catchlight, high on the pupil's left.
    expect(Math.min(...at(data, 23, 28))).toBeGreaterThan(150);
  });

  it('takes a dull red pupil for no pet’s shine', () => {
    const data = face();
    const before = at(data, 23, 31);
    fixRedEye(
      data,
      S,
      S,
      { x: 10, y: 15, width: 60, height: 30 },
      { pupil: 50, darken: 50, kind: 'pet' },
    );
    // A dull red is no shine: a person's eye wants the red fix.
    expect(at(data, 23, 31)).toEqual(before);
  });
});
