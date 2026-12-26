import { describe, expect, it } from 'vitest';

import { dilate, spotOffset } from '../../src/retouch/spot';
import { discHole, picture } from './helpers';

describe('dilate', () => {
  it('grows a mask by a square of the radius', () => {
    const mask = new Uint8Array(25);
    mask[12] = 1;
    expect([...dilate(mask, 5, 5, 1)]).toEqual([
      0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0,
    ]);
  });
});

describe('spotOffset', () => {
  it('copies from where the surroundings look alike, outside the spot', () => {
    const [w, h] = [160, 80];
    // Vertical stripes on the left, horizontal stripes on the right, and a
    // red blemish in the horizontal ones.
    const image = picture(w, h, (x, y) => {
      if ((x - 110) ** 2 + (y - 40) ** 2 <= 25) return [255, 0, 0];
      const on = x < 80 ? x % 6 < 3 : y % 6 < 3;
      return on ? [220, 220, 220] : [40, 40, 40];
    });
    const hole = discHole(w, h, 110, 40, 6);
    const offset = spotOffset(image, hole, 12);
    expect(offset).not.toBeNull();
    if (!offset) return;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!hole[y * w + x]) continue;
        const sx = x + offset.dx;
        const sy = y + offset.dy;
        // From the horizontal stripes, in step with them, not the spot.
        expect(sx).toBeGreaterThanOrEqual(80);
        expect((sx - 110) ** 2 + (sy - 40) ** 2).toBeGreaterThan(36);
      }
    }
    expect(Math.abs(offset.dy) % 6).toBe(0);
  });

  it('finds nothing when there is no spot', () => {
    const image = picture(20, 20, () => [0, 0, 0]);
    expect(spotOffset(image, new Uint8Array(400), 4)).toBeNull();
  });

  it('never copies from where the picture is clear, nor counts it as black', () => {
    const [w, h] = [160, 80];
    // Everything but a band on the right is clear; a dark spot in the band.
    const image = picture(w, h, (x, y) =>
      (x - 120) ** 2 + (y - 40) ** 2 <= 16 ? [10, 10, 10] : [200, 190, 180],
    );
    for (let y = 0; y < h; y++)
      image.data.fill(0, y * w * 4, (y * w + 108) * 4);
    const hole = discHole(w, h, 120, 40, 6);
    const offset = spotOffset(image, hole, 12);
    expect(offset).not.toBeNull();
    for (let i = 0; i < hole.length; i++) {
      if (!hole[i] || !offset) continue;
      expect((i % w) + offset.dx).toBeGreaterThanOrEqual(108);
    }
  });

  it('finds the next best place, apart from those found before', () => {
    const [w, h] = [160, 80];
    const image = picture(w, h, (x, y) => {
      const spot = (x - 80) ** 2 + (y - 40) ** 2 <= 16;
      return spot ? [255, 0, 0] : [100 + ((x * 7 + y * 13) % 11), 120, 90];
    });
    const hole = discHole(w, h, 80, 40, 5);
    const found: { dx: number; dy: number }[] = [];
    for (let i = 0; i < 4; i++) {
      const next = spotOffset(image, hole, 10, found);
      if (!next) break;
      for (const { dx, dy } of found) {
        expect(Math.hypot(next.dx - dx, next.dy - dy)).toBeGreaterThanOrEqual(
          6,
        );
      }
      found.push(next);
    }
    expect(found).toHaveLength(4);
    // The first is the one found with none before.
    expect(found[0]).toEqual(spotOffset(image, hole, 10));
  });
});
