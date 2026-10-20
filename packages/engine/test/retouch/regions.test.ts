import { describe, expect, it } from 'vitest';

import { holeRegions } from '../../src/retouch/regions';

/** A `width` × `height` hole with the boxes set. */
function holeOf(
  width: number,
  height: number,
  boxes: [number, number, number, number][],
) {
  const hole = new Uint8Array(width * height);
  for (const [x0, y0, w, h] of boxes) {
    for (let y = y0; y < y0 + h; y++) {
      for (let x = x0; x < x0 + w; x++) hole[y * width + x] = 1;
    }
  }
  return hole;
}

describe('holeRegions', () => {
  it('fills things far apart one by one, each at its own size', () => {
    const hole = holeOf(200, 100, [
      [10, 10, 10, 20],
      [150, 60, 8, 16],
    ]);
    const { boxes, labels } = holeRegions(hole, 200, 100);
    expect(boxes).toEqual([
      { x: 10, y: 10, width: 10, height: 20 },
      { x: 150, y: 60, width: 8, height: 16 },
    ]);
    expect(labels[15 * 200 + 15]).toBe(1);
    expect(labels[65 * 200 + 152]).toBe(2);
    expect(labels[0]).toBe(0);
  });

  it('keeps things close together as one: a couple walking side by side', () => {
    const hole = holeOf(200, 100, [
      [40, 20, 10, 40],
      [52, 22, 10, 40],
    ]);
    const { boxes } = holeRegions(hole, 200, 100);
    expect(boxes).toEqual([{ x: 40, y: 20, width: 22, height: 42 }]);
  });

  it('is the same at any size, as a preview and the full photo', () => {
    const small = holeRegions(
      holeOf(100, 50, [
        [5, 5, 5, 10],
        [20, 5, 5, 10],
      ]),
      100,
      50,
    );
    const large = holeRegions(
      holeOf(400, 200, [
        [20, 20, 20, 40],
        [80, 20, 20, 40],
      ]),
      400,
      200,
    );
    expect(small.boxes.length).toBe(large.boxes.length);
  });
});
