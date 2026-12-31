import { describe, expect, it } from 'vitest';

import { warpPoint, warpStyle } from '../../../src/core/place/placement';
import { WARP_STYLES, warpMap } from '../../../src/core/place/warp-styles';

const grid = [0, 0.25, 0.5, 0.75, 1];

describe('warp styles', () => {
  it('changes nothing at no bend, for every style', () => {
    for (const style of WARP_STYLES) {
      const map = warpMap(style, 0, { aspect: 3 });
      for (const s of grid) {
        for (const t of grid) {
          const [x, y] = map(s, t);
          expect(x).toBeCloseTo(s, 9);
          expect(y).toBeCloseTo(t, 9);
        }
      }
    }
  });

  it('bends an arc on circles, its middle row as long as the box is wide', () => {
    const aspect = 4;
    const map = warpMap('arc', 100, { aspect });
    // The middle stays put; the ends of the middle row come down.
    expect(map(0.5, 0.5)[0]).toBeCloseTo(0.5, 9);
    expect(map(0.5, 0.5)[1]).toBeCloseTo(0.5, 9);
    expect(map(0, 0.5)[1]).toBeGreaterThan(0.5);
    // Its length, in the box's units (width `aspect`, height 1).
    let length = 0;
    let [px, py] = map(0, 0.5);
    for (let i = 1; i <= 400; i++) {
      const [x, y] = map(i / 400, 0.5);
      length += Math.hypot((x - px) * aspect, y - py);
      px = x;
      py = y;
    }
    expect(length).toBeCloseTo(aspect, 3);
    // The sides fan out: the top of a side is further out than its bottom.
    expect(map(0, 0)[0]).toBeLessThan(map(0, 1)[0]);
    // Bent the other way, the same arc upside down.
    const down = warpMap('arc', -100, { aspect });
    const [x, y] = down(0.1, 0.2);
    const [ux, uy] = map(0.1, 0.8);
    expect(x).toBeCloseTo(ux, 9);
    expect(y).toBeCloseTo(1 - uy, 9);
  });

  it('bends along the height when its axis is vertical', () => {
    const across = warpMap('flag', 80);
    const down = warpMap('flag', 80, { axis: 'vertical' });
    const [x, y] = across(0.3, 0.6);
    const [dx, dy] = down(0.6, 0.3);
    expect(dx).toBeCloseTo(y, 9);
    expect(dy).toBeCloseTo(x, 9);
  });

  it('grows one side with the distortions', () => {
    const map = warpMap('arc', 0, { horizontal: 60, vertical: -40 });
    // Above zero, the right side is taller than the left.
    const left = map(0, 1)[1] - map(0, 0)[1];
    const right = map(1, 1)[1] - map(1, 0)[1];
    expect(right).toBeGreaterThan(left);
    // Below zero, the top is wider than the bottom.
    const top = map(1, 0)[0] - map(0, 0)[0];
    const bottom = map(1, 1)[0] - map(0, 1)[0];
    expect(top).toBeGreaterThan(bottom);
  });

  it('makes a picture’s mesh through the same map', () => {
    const map = warpMap('arch', 70);
    const mesh = warpStyle('arch', 70);
    expect(mesh.columns).toBe(5);
    // Through every point of the mesh.
    const [x, y] = map(0.25, 0.75);
    const [mx, my] = warpPoint(mesh, 0.25, 0.75);
    expect(mx).toBeCloseTo(x, 4);
    expect(my).toBeCloseTo(y, 4);
  });
});
