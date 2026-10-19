import { describe, expect, it } from 'vitest';

import {
  dustAndScratches,
  emboss,
  findEdges,
  highPass,
  oilPaint,
  rankFilter,
  solarize,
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
