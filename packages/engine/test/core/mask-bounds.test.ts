import { describe, expect, it } from 'vitest';

import {
  generationRegion,
  maskBounds,
  matchToSurround,
  workingSize,
} from '../../src/core/generate-region';

describe('generative fill’s region', () => {
  it('finds what a mask covers', () => {
    const alpha = new Uint8ClampedArray(10 * 8 * 4);
    for (const [x, y] of [
      [3, 2],
      [6, 5],
    ]) {
      alpha[(y * 10 + x) * 4 + 3] = 255;
    }
    expect(maskBounds(alpha, 10, 8)).toEqual({
      x: 3,
      y: 2,
      width: 4,
      height: 4,
    });
    expect(maskBounds(new Uint8ClampedArray(10 * 8 * 4), 10, 8)).toBeNull();
  });

  it('shows the model the mask with as much again around it, inside the picture', () => {
    const { box, width, height } = generationRegion(
      { x: 400, y: 300, width: 200, height: 100 },
      { width: 2000, height: 1000 },
    );
    expect(box).toEqual({ x: 300, y: 250, width: 400, height: 200 });
    // Brought up to the least the model works at, its shape kept.
    expect(width).toBe(512);
    expect(height).toBe(256);
    // At the picture's edge it stops there.
    const edge = generationRegion(
      { x: 0, y: 0, width: 100, height: 100 },
      { width: 300, height: 300 },
    );
    expect(edge.box).toEqual({ x: 0, y: 0, width: 150, height: 150 });
  });

  it('works at sides of 16, its long side at most 768', () => {
    expect(workingSize({ width: 4000, height: 3000 })).toEqual({
      width: 768,
      height: 576,
    });
    expect(workingSize({ width: 600, height: 50 })).toEqual({
      width: 608,
      height: 64,
    });
  });

  it('brings what was made to the color around it, keeping its own detail', () => {
    const width = 8;
    const height = 8;
    const shown = new Uint8ClampedArray(width * height * 4).fill(100);
    const made = new Uint8ClampedArray(width * height * 4);
    const mask = new Uint8ClampedArray(width * height);
    for (let i = 0; i < width * height; i++) {
      // The model made it all 20 brighter, and a dark dot in the mask.
      made.set([120, 120, 120, 255], i * 4);
      const x = i % width;
      const y = Math.floor(i / width);
      if (x >= 2 && x < 6 && y >= 2 && y < 6) mask[i] = 255;
    }
    made.set([40, 40, 40, 255], (4 * width + 4) * 4);
    matchToSurround(made, shown, mask, width, height, 2);
    expect(made[0]).toBeCloseTo(100, 0);
    // Inside the mask: the same cast taken off, the dot still a dot.
    expect(made[(3 * width + 3) * 4]).toBeCloseTo(100, 0);
    expect(made[(4 * width + 4) * 4]).toBeCloseTo(20, 0);
  });
});
