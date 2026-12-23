import { describe, expect, it } from 'vitest';

import {
  type DistortMethod,
  type DistortSettings,
  distort,
  distortMap,
} from '../../src/filters/distort';
import type { Planes } from '../../src/filters/planes';

const SIZE = 64;

/** A picture whose red is its x and green its y. */
function ramp(): Planes {
  const data = new Float32Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      data.set([x, y, 0, 255], (y * SIZE + x) * 4);
    }
  }
  return { width: SIZE, height: SIZE, data };
}

const at = (planes: Planes, x: number, y: number) => {
  const i = (y * planes.width + x) * 4;
  return [planes.data[i], planes.data[i + 1]];
};

const settings = (over: Partial<DistortSettings>): DistortSettings => ({
  method: 'spherize',
  amount: 0,
  angle: 0,
  waves: 4,
  height: 2,
  ...over,
});

describe('distort', () => {
  it('spherize swells the middle and leaves the corners', () => {
    const out = distort(ramp(), settings({ method: 'spherize', amount: 100 }));
    // A pixel right of center reads from nearer the center.
    const [x] = at(out, 44, 32);
    expect(x).toBeLessThan(44);
    expect(x).toBeGreaterThan(31.5);
    expect(at(out, 1, 1)).toEqual([1, 1]);
    // Inward: reads from farther out.
    const [inward] = at(distort(ramp(), settings({ amount: -100 })), 44, 32);
    expect(inward).toBeGreaterThan(44);
  });

  it('pinch squeezes the middle in', () => {
    const [x] = at(
      distort(ramp(), settings({ method: 'pinch', amount: 80 })),
      40,
      32,
    );
    expect(x).toBeGreaterThan(40);
  });

  it('twirl turns the middle most and the edge not at all', () => {
    const out = distort(ramp(), settings({ method: 'twirl', angle: 90 }));
    const [x, y] = at(out, 40, 32);
    expect(Math.abs(y - 32)).toBeGreaterThan(2);
    expect(x).toBeLessThan(40);
    expect(at(out, 63, 32)[1]).toBeCloseTo(32, 0);
  });

  it('wave moves pixels by about its height', () => {
    const out = distort(
      ramp(),
      settings({ method: 'wave', waves: 4, height: 5 }),
    );
    let most = 0;
    for (let y = 0; y < SIZE; y++) {
      most = Math.max(most, Math.abs(at(out, 32, y)[0] - 32));
    }
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThan(4.5);
  });

  it('polar coordinates and back return the picture', () => {
    const polar = distort(ramp(), settings({ method: 'polar' }));
    // The top edge (y = 0) is now the middle.
    expect(at(polar, 32, 32)[1]).toBeLessThan(2);
    const back = distort(polar, settings({ method: 'rectangular' }));
    const [x, y] = at(back, 20, 40);
    expect(x).toBeCloseTo(20, -1);
    expect(y).toBeCloseTo(40, -1);
  });
});

describe('distort round a center of its own', () => {
  const METHODS: DistortMethod[] = [
    'spherize',
    'pinch',
    'twirl',
    'wave',
    'ripple',
    'zigzag',
    'polar',
    'rectangular',
  ];
  const ROUND: DistortMethod[] = ['spherize', 'pinch', 'twirl', 'zigzag'];
  const hashOf = async (
    method: DistortMethod,
    over: Partial<DistortSettings>,
  ) => {
    const maps: number[] = [];
    for (const [width, height] of [
      [97, 64],
      [64, 97],
      [50, 50],
    ]) {
      const map = distortMap(
        width,
        height,
        settings({ method, amount: 60, angle: 130, waves: 5, ...over }),
        -1,
      );
      maps.push(...new Uint8Array(map.buffer));
    }
    const hash = await crypto.subtle.digest('SHA-256', Uint8Array.from(maps));
    return Array.from(new Uint8Array(hash, 0, 8), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
  };
  /** Where each method read before it had a center (2026-12-23). */
  const BEFORE: Record<DistortMethod, string> = {
    spherize: 'bee567e6eab77627',
    pinch: '556ebda5fa6922ae',
    twirl: 'a04a86061a6bcac3',
    wave: 'df1ddd775450d9a7',
    ripple: '8ee6ce72edd8899d',
    zigzag: '9e91465b25eb584b',
    polar: '42fbfde8c0aab70b',
    rectangular: '8a8ff2e091c8112b',
  };

  it.each(METHODS)(
    '%s in the middle, or with none given, is as it was',
    async (method) => {
      expect(await hashOf(method, {})).toBe(BEFORE[method]);
      expect(await hashOf(method, { centerX: 50, centerY: 50 })).toBe(
        BEFORE[method],
      );
    },
  );

  it.each(ROUND)('%s works round the center it is given', (method) => {
    const [width, height] = [80, 60];
    const at = (over: Partial<DistortSettings>) =>
      distortMap(
        width,
        height,
        settings({ method, amount: 60, angle: 130, ...over }),
        Number.NaN,
      );
    const middle = at({});
    const moved = at({ centerX: 25, centerY: 75 });
    // A quarter left and a quarter down: every pixel that both have reads
    // from as far away as it did, only moved.
    const [dx, dy] = [-20, 15];
    let same = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const [tx, ty] = [x + dx, y + dy];
        if (tx < 0 || ty >= height) continue;
        const from = (y * width + x) * 2;
        const to = (ty * width + tx) * 2;
        if (Number.isNaN(middle[from])) {
          expect(moved[to]).toBeNaN();
          continue;
        }
        same++;
        expect(moved[to]).toBeCloseTo(middle[from] + dx, 3);
        expect(moved[to + 1]).toBeCloseTo(middle[from + 1] + dy, 3);
      }
    }
    expect(same).toBeGreaterThan(1000);
  });

  it('polar puts the top edge where the center is, and back reads it from there', () => {
    const [width, height] = [80, 60];
    const mapOf = (method: DistortMethod) => {
      const over = { method, centerX: 25, centerY: 75 };
      const map = distortMap(width, height, settings(over), -1);
      return (x: number, y: number) =>
        map.subarray((y * width + x) * 2, (y * width + x) * 2 + 2);
    };
    const polar = mapOf('polar');
    const back = mapOf('rectangular');
    expect(polar(20, 45)[1]).toBeLessThan(2);
    for (let x = 0; x < width; x++) {
      expect(back(x, 0)[0]).toBeCloseTo(19.5, 5);
      expect(back(x, 0)[1]).toBeCloseTo(44.5, 5);
    }
    // There and back: where polar reads for the pixel back reads.
    let there = 0;
    for (let y = 10; y < height; y += 5) {
      for (let x = 5; x < width; x += 5) {
        const [px, py] = back(x, y);
        if (px < 0 || py < 0 || px > width - 1 || py > height - 1) continue;
        there++;
        const [rx, ry] = polar(Math.round(px), Math.round(py));
        const across = Math.abs(rx - x);
        expect(Math.min(across, width - across)).toBeLessThan(3);
        expect(Math.abs(ry - y)).toBeLessThan(2);
      }
    }
    expect(there).toBeGreaterThan(40);
  });

  it('holds the edge pixels where it reads off the picture, at its corners too', () => {
    for (const method of METHODS) {
      for (const [centerX, centerY] of [
        [0, 0],
        [100, 0],
        [0, 100],
        [100, 100],
      ]) {
        const { data } = distort(
          ramp(),
          settings({ method, amount: 80, angle: 200, centerX, centerY }),
        );
        for (let i = 0; i < data.length; i += 4) {
          // Never clear, and nothing past the ramp's ends.
          expect(data[i + 3]).toBe(255);
          expect(data[i]).toBeGreaterThanOrEqual(0);
          expect(data[i]).toBeLessThanOrEqual(SIZE - 1);
        }
      }
    }
  });
});
