import { describe, expect, it } from 'vitest';

import { boundaryWarp, cropToFilled } from '../../src/stack/boundary-warp';
import { fillEdges } from '../../src/stack/fill-edges';
import type { Pixels } from '../../src/stack/panorama';

/** A panorama whose picture bows: its top and bottom curve in toward the ends, clear outside. */
function bowed(width: number, height: number): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let x = 0; x < width; x++) {
    const sag = 0.2 * height * ((2 * x) / (width - 1) - 1) ** 2;
    for (let y = 0; y < height; y++) {
      if (y < sag || y > height - 1 - sag) continue;
      // Stripes across, so a column's stretch shows in where they fall.
      const v = Math.floor(((y - sag) / (height - 1 - 2 * sag)) * 4) % 2;
      data.set([v * 255, 100, 50, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

const clear = ({ data }: Pixels) => {
  let n = 0;
  for (let p = 3; p < data.length; p += 4) if (data[p] < 128) n++;
  return n / (data.length / 4);
};

describe('boundary warp', () => {
  it('fills the rectangle at 100, about half way at 50, and nothing at 0', () => {
    const pano = bowed(200, 100);
    expect(clear(pano)).toBeGreaterThan(0.1);
    expect(boundaryWarp(pano, 0)).toBe(pano);
    const half = boundaryWarp(pano, 0.5);
    const full = boundaryWarp(pano, 1);
    expect(clear(full)).toBeLessThan(0.01);
    expect(clear(half)).toBeLessThan(clear(pano) * 0.7);
    expect(clear(half)).toBeGreaterThan(clear(full));
    expect(full.width).toBe(200);
    expect(full.height).toBe(100);
  });

  it('stretches each column to the height: an end column’s stripes land where the middle’s are', () => {
    const full = boundaryWarp(bowed(200, 100), 1);
    const red = (x: number, y: number) => full.data[(y * 200 + x) * 4];
    // Rows 0–24 dark, 25–49 light… in the middle, and near the ends too.
    for (const x of [10, 100, 190]) {
      expect(red(x, 12)).toBeLessThan(60);
      expect(red(x, 37)).toBeGreaterThan(200);
      expect(red(x, 62)).toBeLessThan(60);
      expect(red(x, 87)).toBeGreaterThan(200);
    }
  });

  it('brings no black in from the clear', () => {
    const full = boundaryWarp(bowed(200, 100), 1);
    for (let p = 0; p < full.data.length; p += 4) {
      if (full.data[p + 3] > 0) expect(full.data[p + 1]).toBeGreaterThan(95);
    }
  });

  it('leaves a picture with no clear as it is', () => {
    const pano = bowed(200, 100);
    const filled = cropToFilled(pano);
    expect(clear(filled)).toBe(0);
    expect(cropToFilled(filled)).toBe(filled);
    expect(boundaryWarp(filled, 1).data).toEqual(filled.data);
  });

  it('keeps more after the warp than a crop alone', () => {
    const pano = bowed(200, 100);
    const cropped = cropToFilled(pano);
    const warped = cropToFilled(boundaryWarp(pano, 1));
    expect(warped.width * warped.height).toBeGreaterThan(
      1.4 * cropped.width * cropped.height,
    );
  });
});

describe('fill edges', () => {
  it('fills the clear from the picture, every pixel opaque, the picture kept', () => {
    const pano = bowed(120, 60);
    const filled = fillEdges(pano);
    expect(clear(filled)).toBe(0);
    expect(filled.data.every((v, k) => k % 4 !== 3 || v === 255)).toBe(true);
    // What was picture stays; what was clear takes the picture's colors.
    for (let p = 0; p < pano.data.length; p += 4) {
      if (pano.data[p + 3] === 255) {
        expect(filled.data[p]).toBe(pano.data[p]);
      } else {
        expect(Math.abs(filled.data[p + 1] - 100)).toBeLessThan(10);
      }
    }
    expect(fillEdges(filled)).toBe(filled);
  });

  it('given a hole, fills only there: the clear outside it stays', () => {
    const pano = bowed(120, 60);
    const { width, height } = pano;
    // The left half's clear only.
    const hole = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width / 2; x++) {
        const p = y * width + x;
        if (pano.data[p * 4 + 3] < 128) hole[p] = 1;
      }
    }
    const filled = fillEdges(pano, hole);
    for (let p = 0; p < width * height; p++) {
      const a = filled.data[p * 4 + 3];
      if (hole[p]) expect(a).toBe(255);
      else expect(a).toBe(pano.data[p * 4 + 3]);
    }
  });
});

describe('the edges of the GPU engine’s levels', () => {
  /** `bowed` as levels, its red past white. */
  const bowedLevels = (width: number, height: number) => {
    const bytes = bowed(width, height);
    return {
      width,
      height,
      data: Float32Array.from(bytes.data, (v, i) =>
        i % 4 === 0 ? v * 1.5 : v,
      ),
    };
  };

  it('warps, crops and fills levels as bytes, unrounded', () => {
    const pano = bowedLevels(200, 100);
    const warped = boundaryWarp(pano, 0.6);
    expect(warped.data).toBeInstanceOf(Float32Array);
    let red = 0;
    for (let i = 0; i < warped.data.length; i += 4) {
      red = Math.max(red, warped.data[i]);
    }
    expect(red).toBeCloseTo(382.5, 3);
    const bytes = boundaryWarp(bowed(200, 100), 0.6);
    let apart = 0;
    for (let i = 0; i < bytes.data.length; i++) {
      if (i % 4 === 0) continue;
      apart = Math.max(apart, Math.abs(bytes.data[i] - warped.data[i]));
    }
    // Bytes round after the columns and again after the rows.
    expect(apart).toBeLessThanOrEqual(1);
    const cropped = cropToFilled(warped);
    expect(cropped.data).toBeInstanceOf(Float32Array);
    expect(cropped.width).toBe(cropToFilled(bytes).width);
    const filled = fillEdges(pano);
    expect(filled.data).toBeInstanceOf(Float32Array);
    expect(filled.data.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true);
  });
});
