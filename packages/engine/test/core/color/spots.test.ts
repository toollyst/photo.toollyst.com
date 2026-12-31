import { describe, expect, it } from 'vitest';

import {
  findSpots,
  spotDetail,
  spotMap,
  spotShades,
} from '../../../src/core/color/spots';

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

/**
 * A 24 MP sky with a camera's noise and round dust ten levels darker on it,
 * as its copy 2048 pixels wide shows it: each pixel the mean of those it is
 * made of.
 */
function noisySky(dust: { x: number; y: number; across: number }[]) {
  const [full, tall] = [6000, 4000];
  const width = 2048;
  const scale = full / width;
  const height = Math.round(tall / scale);
  let seed = 11;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  const noise = () =>
    4 *
    Math.sqrt(-2 * Math.log(random() || 1e-9)) *
    Math.cos(6.2832 * random());
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      let count = 0;
      for (let fy = Math.floor(y * scale); fy < (y + 1) * scale; fy++) {
        for (let fx = Math.floor(x * scale); fx < (x + 1) * scale; fx++) {
          const spot = dust.some(
            (each) =>
              (fx - each.x) ** 2 + (fy - each.y) ** 2 <= (each.across / 2) ** 2,
          );
          sum += 150 + (40 * fy) / tall - (spot ? 10 : 0) + noise();
          count++;
        }
      }
      const i = (y * width + x) * 4;
      const level = Math.round(sum / count);
      data[i] = level;
      data[i + 1] = level;
      data[i + 2] = level;
      data[i + 3] = 255;
    }
  }
  return { width, height, data, scale };
}

it('shows dust of 5, 10 and 20 px in a noisy 24 MP sky far darker than what is round it', () => {
  const dust = [5, 10, 20].map((across, i) => ({
    x: 1500 + 1500 * i,
    y: 2000,
    across,
  }));
  const { scale, ...sky } = noisySky(dust);
  const { data } = spotMap(sky);
  const shade = (x: number, y: number) => data[(y * sky.width + x) * 4];
  for (const { x, y } of dust) {
    const [cx, cy] = [Math.floor(x / scale), Math.floor(y / scale)];
    let darkest = 255;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        darkest = Math.min(darkest, shade(cx + dx, cy + dy));
      }
    }
    let sum = 0;
    let count = 0;
    for (let dy = -30; dy <= 30; dy++) {
      for (let dx = -30; dx <= 30; dx++) {
        if (Math.hypot(dx, dy) < 8) continue;
        sum += shade(cx + dx, cy + dy);
        count++;
      }
    }
    expect(sum / count - darkest).toBeGreaterThan(80);
  }
});

it('is the same made at another sensitivity from what is kept of the picture', () => {
  const picture = sky();
  const { detail } = spotDetail(picture);
  for (const sensitivity of [10, 50, 90]) {
    expect(spotShades(detail, sensitivity)).toEqual(
      spotMap(picture, sensitivity).data,
    );
  }
});
