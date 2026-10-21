import { describe, expect, it } from 'vitest';

import { fixRedEye } from '../../src/retouch/red-eye';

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
