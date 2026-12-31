import { describe, expect, it } from 'vitest';

import { normalizeStroke } from '../../src/core/path/stroke';
import { cloneSourceMover } from '../../src/retouch/clone-source';

const stroke = (fromTransform: unknown) =>
  normalizeStroke({
    erase: false,
    size: 10,
    points: [0.5, 0.5, 0.6, 0.5],
    from: { x: 0.25, y: 0.25 },
    fromTransform,
  });

describe('Clone Source', () => {
  it('keeps a transform only when it changes something, never flat', () => {
    expect(stroke({ width: 100, height: 100, angle: 360 })).not.toHaveProperty(
      'fromTransform',
    );
    expect(
      stroke({ width: -200, height: 0, angle: 190 })?.fromTransform,
    ).toEqual({ width: -200, height: 1, angle: -170 });
    // Without a source there is nothing to transform.
    expect(
      normalizeStroke({
        erase: false,
        size: 10,
        points: [0.5, 0.5],
        fromTransform: { width: 50, height: 50, angle: 0 },
      }),
    ).not.toHaveProperty('fromTransform');
  });

  it('reads the source scaled, flipped and turned about its point', () => {
    // A 200 × 100 picture: the source at (50, 25), the stroke from (100, 50).
    const twice = cloneSourceMover(
      stroke({ width: 200, height: 200, angle: 0 }) as never,
      200,
      100,
    );
    // Twice as big: 10 px from the start reads 5 px from the source.
    expect(twice?.([110, 50])).toEqual([55, 25]);
    const flipped = cloneSourceMover(
      stroke({ width: -100, height: 100, angle: 0 }) as never,
      200,
      100,
    );
    expect(flipped?.([110, 50])).toEqual([40, 25]);
    const turned = cloneSourceMover(
      stroke({ width: 100, height: 100, angle: 90 }) as never,
      200,
      100,
    );
    // A quarter turn clockwise: what lands below the start was to its right.
    const [x, y] = turned?.([100, 60]) ?? [];
    expect(x).toBeCloseTo(60);
    expect(y).toBeCloseTo(25);
    expect(cloneSourceMover(stroke(null) as never, 200, 100)).toBeNull();
  });
});
