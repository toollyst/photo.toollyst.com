import { describe, expect, it } from 'vitest';

import { findSpots, spotMap } from '../../../src/core/color/spots';

const WIDTH = 400;
const HEIGHT = 300;

/**
 * An even sky (light going down), three dust dots 40 levels darker, a faint
 * one 12 lighter, a big dark block (an edge, not a spot) and a busy patch of
 * noise with a dot in it.
 */
function sky() {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      let level = 120 + (80 * y) / HEIGHT;
      const near = (cx: number, cy: number, r: number) =>
        (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
      if (near(100, 80, 2) || near(300, 150, 2) || near(200, 250, 2)) {
        level -= 40;
      }
      if (near(60, 200, 2)) level += 12;
      if (x >= 20 && x < 120 && y >= 120 && y < 180) level = 30;
      if (x >= 320 && y >= 220) {
        level += (random() - 0.5) * 80;
        if (near(360, 260, 2)) level -= 40;
      }
      const i = (y * WIDTH + x) * 4;
      data[i] = level;
      data[i + 1] = level;
      data[i + 2] = level;
      data[i + 3] = 255;
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

describe('Visualize Spots', () => {
  const picture = sky();

  it('finds the dust in the even sky, not the block’s edge or the busy patch', () => {
    const spots = findSpots(picture);
    const at = spots
      // The middle of a pixel: its left edge and half of it.
      .map(({ x, y }) => [
        Math.round(x * WIDTH - 0.5),
        Math.round(y * HEIGHT - 0.5),
      ])
      .sort((a, b) => a[0] - b[0]);
    expect(at).toEqual([
      [100, 80],
      [200, 250],
      [300, 150],
    ]);
    for (const spot of spots) {
      // 5 px across of the 300 px side; 40 levels darker (about 16, less what is round it).
      expect(spot.size).toBeCloseTo(5 / 300, 3);
      expect(spot.contrast).toBeGreaterThan(10);
    }
  });

  it('finds fainter ones the higher the sensitivity', () => {
    const faint = (sensitivity: number) =>
      findSpots(picture, { sensitivity, most: 100 }).some(
        ({ x, y }) =>
          Math.round(x * WIDTH - 0.5) === 60 &&
          Math.round(y * HEIGHT - 0.5) === 200,
      );
    expect(faint(50)).toBe(false);
    expect(faint(100)).toBe(true);
    expect(findSpots(picture, { most: 1 })).toHaveLength(1);
  });

  it('shows the even parts white and what stands out dark', () => {
    const map = spotMap(picture);
    const shade = (x: number, y: number) => map.data[(y * WIDTH + x) * 4];
    expect(shade(250, 50)).toBeGreaterThan(240);
    expect(shade(100, 80)).toBeLessThan(40);
    // The block's edge stands out too: the view shows it, the list does not.
    expect(shade(120, 150)).toBeLessThan(40);
  });
});
