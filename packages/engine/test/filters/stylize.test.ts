import { describe, expect, it } from 'vitest';

import {
  despeckle,
  diffuse,
  dustAndScratches,
  emboss,
  findEdges,
  highPass,
  oilPaint,
  rankFilter,
  solarize,
  tiles,
  traceContour,
  wind,
} from '../../src/filters/stylize';

const SIZE = 24;

function picture(color: (x: number, y: number) => number) {
  const data = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = color(x, y);
      data.set([v, v, v, 255], (y * SIZE + x) * 4);
    }
  }
  return { data, width: SIZE, height: SIZE };
}

const at = (data: Uint8ClampedArray, x: number, y: number) =>
  data[(y * SIZE + x) * 4];
const halves = () => picture((x) => (x < SIZE / 2 ? 40 : 220));

describe('stylize', () => {
  it('emboss is gray where flat and light or dark at an edge', () => {
    const out = emboss(halves(), 0, 1, 100);
    expect(at(out, 3, 5)).toBe(128);
    expect(at(out, SIZE / 2, 5)).toBeGreaterThan(200);
  });

  it('find edges draws the edge dark on white', () => {
    const out = findEdges(halves());
    expect(at(out, 3, 5)).toBe(255);
    expect(at(out, SIZE / 2, 5)).toBeLessThan(100);
  });

  it('solarize turns the bright half negative', () => {
    const out = solarize(halves());
    expect(at(out, 3, 5)).toBe(40);
    expect(at(out, 20, 5)).toBe(35);
  });

  it('oil paint flattens noise and keeps the edge', () => {
    const noisy = picture(
      (x, y) => (x < SIZE / 2 ? 60 : 200) + ((x * 7 + y * 3) % 4) * 6,
    );
    const out = oilPaint(noisy, 4);
    const left = [3, 5, 7].map((x) => at(out, x, 10));
    expect(Math.max(...left) - Math.min(...left)).toBeLessThan(8);
    expect(
      at(out, SIZE / 2 + 1, 10) - at(out, SIZE / 2 - 2, 10),
    ).toBeGreaterThan(100);
  });

  it('high pass keeps only fine detail on gray', () => {
    const flat = highPass(
      picture(() => 90),
      3,
    );
    expect(at(flat, 10, 10)).toBe(128);
    const edge = highPass(halves(), 3);
    expect(at(edge, SIZE / 2, 10)).toBeGreaterThan(140);
    expect(at(edge, SIZE / 2 - 1, 10)).toBeLessThan(116);
  });

  it('median, minimum and maximum rank each neighbourhood', () => {
    const speck = picture((x, y) => (x === 10 && y === 10 ? 255 : 50));
    expect(at(rankFilter(speck, 1, 0.5), 10, 10)).toBe(50);
    expect(at(rankFilter(speck, 1, 1), 11, 11)).toBe(255);
    expect(at(rankFilter(halves(), 2, 0), SIZE / 2 + 1, 5)).toBe(40);
  });

  it('dust & scratches clears specks over the threshold only', () => {
    const speck = picture((x, y) => (x === 10 && y === 10 ? 255 : 50));
    expect(at(dustAndScratches(speck, 1, 20), 10, 10)).toBe(50);
    expect(at(dustAndScratches(speck, 1, 250), 10, 10)).toBe(255);
  });
});

describe('stylize on floats', () => {
  /** Colored and varied, half see-through at the right: what every channel and alpha go through. */
  function varied() {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = ((x * 37 + y * 101) % 211) + (x < SIZE / 2 ? 0 : 40);
        data.set(
          [v, 255 - v, (x * y) % 256, x < SIZE - 3 ? 255 : 128],
          (y * SIZE + x) * 4,
        );
      }
    }
    return { data, width: SIZE, height: SIZE };
  }
  const floats = (p: { data: Uint8ClampedArray }) => ({
    ...varied(),
    data: Float32Array.from(p.data),
  });

  it('gives the bytes, unrounded, on whole levels (one store)', () => {
    const p = varied();
    const f = floats(p);
    const cases: [string, ArrayLike<number>, Float32Array][] = [
      ['edges', findEdges(p), findEdges(f)],
      ['oil', oilPaint(p, 3), oilPaint(f, 3)],
      ['diffuse', diffuse(p, 'darken', 2), diffuse(f, 'darken', 2)],
    ];
    for (const [name, bytes, out] of cases) {
      expect(out, name).toBeInstanceOf(Float32Array);
      expect(Uint8ClampedArray.from(out), name).toEqual(bytes);
    }
    // Find Edges and Oil Paint work out values between levels.
    expect(findEdges(f).some((v) => !Number.isInteger(v))).toBe(true);
    expect(oilPaint(f, 3).some((v) => !Number.isInteger(v))).toBe(true);
  });

  it('ranks floats exactly: the bytes on whole levels, light past white kept', () => {
    const p = varied();
    for (const [radius, rank] of [
      [1, 0.5],
      [2, 0.5],
      [2, 0.2],
      [1, 1],
    ]) {
      expect(rankFilter(floats(p), radius, rank)).toEqual(
        Float32Array.from(rankFilter(p, radius, rank)),
      );
    }
    // Past white and between levels: the window's own values.
    const bright = floats(p);
    for (let i = 0; i < bright.data.length; i++) {
      if (i % 4 !== 3) bright.data[i] = bright.data[i] * 2.5 - 40.25;
    }
    const out = rankFilter(bright, 1, 0.5);
    const seen = new Set(bright.data);
    expect(out.every((v) => seen.has(v))).toBe(true);
    expect(Math.max(...out)).toBeGreaterThan(255);
    expect(Math.min(...out)).toBeLessThan(0);
  });
});

describe('more stylize', () => {
  it('diffuses an edge both ways, or only darker or lighter', () => {
    const edge = halves();
    const out = diffuse(edge, 'normal', 2);
    // Next to the edge, some pixels took the other side's tone.
    let crossed = 0;
    for (let y = 0; y < SIZE; y++) {
      if (at(out, SIZE / 2 - 1, y) === 220) crossed++;
      if (at(out, SIZE / 2, y) === 40) crossed++;
    }
    expect(crossed).toBeGreaterThan(0);
    // Darken: the light side may darken, the dark side never lightens.
    const darker = diffuse(edge, 'darken', 2);
    for (let y = 0; y < SIZE; y++) expect(at(darker, 2, y)).toBe(40);
    const lighter = diffuse(edge, 'lighten', 2);
    for (let y = 0; y < SIZE; y++) expect(at(lighter, SIZE - 3, y)).toBe(220);
  });

  it('blows streaks from bright edges the way the wind goes', () => {
    // A bright column on dark: from the left, it trails to the right.
    const column = picture((x) => (x === 6 ? 255 : 0));
    const out = wind(column, 'wind', 'left', 6);
    expect(at(out, 8, 5)).toBeGreaterThan(0);
    expect(at(out, 4, 5)).toBe(0);
    const back = wind(column, 'wind', 'right', 6);
    expect(at(back, 4, 5)).toBeGreaterThan(0);
    expect(at(back, 8, 5)).toBe(0);
    // Blast reaches further.
    const blast = wind(column, 'blast', 'left', 6);
    expect(at(blast, 18, 5)).toBeGreaterThan(at(out, 18, 5));
  });

  it('cuts tiles and shows the gaps as asked', () => {
    const gray = picture(() => 128);
    const out = tiles(gray, 4, 30, 'background', [255, 0, 0]);
    let gaps = 0;
    for (let q = 0; q < out.length; q += 4) if (out[q + 1] === 0) gaps++;
    expect(gaps).toBeGreaterThan(0);
    expect(tiles(gray, 4, 0, 'background', [255, 0, 0])).toEqual(gray.data);
    const inverse = tiles(gray, 4, 30, 'inverse', [0, 0, 0]);
    expect([...new Set(inverse.filter((_, i) => i % 4 === 0))].sort()).toEqual([
      127, 128,
    ]);
  });

  it('traces where a channel crosses the level, on white', () => {
    const out = traceContour(halves(), 128, 'upper');
    expect(at(out, SIZE / 2, 5)).toBe(0);
    expect(at(out, SIZE / 2 - 1, 5)).toBe(255);
    expect(at(out, 2, 5)).toBe(255);
    const lower = traceContour(halves(), 128, 'lower');
    expect(at(lower, SIZE / 2 - 1, 5)).toBe(0);
  });

  it('despeckle clears a speck but keeps an edge sharp', () => {
    const specked = halves();
    specked.data.set([255, 255, 255], (4 * SIZE + 4) * 4);
    const out = despeckle(specked);
    expect(at(out, 4, 4)).toBe(40);
    expect(at(out, SIZE / 2 - 1, 8)).toBe(40);
    expect(at(out, SIZE / 2, 8)).toBe(220);
  });
});
