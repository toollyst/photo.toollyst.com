import { describe, expect, it } from 'vitest';

import { type DistortSettings, distort } from '../../src/filters/distort';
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
