import { describe, expect, it } from 'vitest';

import {
  areaMeasure,
  levelTurn,
  lineMeasure,
} from '../../../src/core/graph/measure';

/** A mask `width` × `height` selecting where `inside` says. */
function maskOf(
  width: number,
  height: number,
  inside: (x: number, y: number) => boolean,
) {
  const mask = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) if (inside(x, y)) mask[y * width + x] = 255;
  return mask;
}

describe('the ruler', () => {
  it('says a line’s length and its angle counterclockwise', () => {
    expect(lineMeasure({ x: 0, y: 0 }, { x: 30, y: 40 })).toEqual({
      dx: 30,
      dy: 40,
      length: 50,
      angle: -53.13,
    });
    expect(lineMeasure({ x: 10, y: 10 }, { x: 0, y: 10 }).angle).toBe(180);
    expect(lineMeasure({ x: 0, y: 10 }, { x: 0, y: 0 }).angle).toBe(90);
  });

  it('levels a line by the smallest turn, or makes it upright', () => {
    // Up to the right by 5°: the canvas turns 5° clockwise.
    expect(levelTurn(5)).toBe(5);
    expect(levelTurn(-5)).toBe(-5);
    // Nearly upright: made upright.
    expect(levelTurn(87)).toBe(-3);
    expect(levelTurn(-178)).toBe(2);
    expect(levelTurn(0)).toBe(0);
  });
});

describe('a selection measured', () => {
  it('a square: its area, outline, bounds', () => {
    const square = maskOf(
      40,
      40,
      (x, y) => x >= 10 && x < 30 && y >= 10 && y < 30,
    );
    const measured = areaMeasure(square, 40, 40);
    expect(measured?.area).toBe(400);
    // 80 round, less a little at each corner.
    expect(measured?.perimeter).toBeGreaterThan(78);
    expect(measured?.perimeter).toBeLessThanOrEqual(80);
    expect(measured?.bounds).toEqual({ x: 10, y: 10, width: 20, height: 20 });
    expect(measured?.circularity).toBeCloseTo(Math.PI / 4, 1);
  });

  it('a disc is nearly round: close when its edge is smooth', () => {
    // Each pixel as much as a 4 × 4 grid in it says (an anti-aliased edge).
    const smooth = new Uint8Array(100 * 100);
    for (let y = 0; y < 100; y++)
      for (let x = 0; x < 100; x++) {
        let inside = 0;
        for (let j = 0; j < 4; j++)
          for (let i = 0; i < 4; i++)
            if (Math.hypot(x + (i + 0.5) / 4 - 50, y + (j + 0.5) / 4 - 50) < 30)
              inside += 1;
        smooth[y * 100 + x] = Math.round((inside / 16) * 255);
      }
    const measured = areaMeasure(smooth, 100, 100);
    const round = 2 * Math.PI * 30;
    expect(Math.abs((measured?.area ?? 0) - Math.PI * 900)).toBeLessThan(10);
    expect(Math.abs((measured?.perimeter ?? 0) - round) / round).toBeLessThan(
      0.02,
    );
    expect(measured?.circularity).toBeGreaterThan(0.95);
    // A hard edge steps: its outline a few percent long.
    const hard = maskOf(
      100,
      100,
      (x, y) => Math.hypot(x + 0.5 - 50, y + 0.5 - 50) < 30,
    );
    const stepped = areaMeasure(hard, 100, 100)?.perimeter ?? 0;
    expect(Math.abs(stepped - round) / round).toBeLessThan(0.07);
  });

  it('a soft edge counts by how much it is selected; nothing is none', () => {
    const half = new Uint8Array(4).fill(128);
    expect(areaMeasure(half, 2, 2)?.area).toBeCloseTo(2.01, 1);
    expect(areaMeasure(new Uint8Array(4), 2, 2)).toBeNull();
  });

  it('the gray values inside, as Photoshop weighs them', () => {
    // Left half black, right half white; the right three quarters selected.
    const width = 4;
    const rgba = new Uint8ClampedArray(width * 4);
    for (let x = 0; x < width; x++)
      rgba.fill(x < 2 ? 0 : 255, x * 4, x * 4 + 4);
    const mask = maskOf(width, 1, (x) => x >= 1);
    const measured = areaMeasure(mask, width, 1, rgba);
    expect(measured?.gray).toEqual({
      mean: 170,
      median: 255,
      min: 0,
      max: 255,
    });
    expect(measured?.integratedDensity).toBe(510);
  });
});
