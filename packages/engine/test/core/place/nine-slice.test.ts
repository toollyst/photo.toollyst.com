import { describe, expect, it } from 'vitest';

import {
  NINE_SLICE_GUIDES,
  nineSliceCells,
  nineSliceCuts,
  slicedSource,
} from '../../../src/core/place/nine-slice';

describe('9-slice scaling', () => {
  const drawn = { x: 100, y: 50, width: 200, height: 100 };

  it('keeps the corners, stretches the edges one way and the middle both', () => {
    const cells = nineSliceCells(drawn, NINE_SLICE_GUIDES, { x: 3, y: 1 });
    expect(cells).toHaveLength(9);
    const [topLeft, top, topRight] = cells;
    // The drawn part moves with the scale; its corners keep 50 × 25.
    expect(topLeft).toEqual({
      from: { x: 100, y: 50, width: 50, height: 25 },
      to: { x: 300, y: 50, width: 50, height: 25 },
    });
    // The top edge takes what the corners leave of 600.
    expect(top.to).toEqual({ x: 350, y: 50, width: 500, height: 25 });
    expect(topRight.to).toEqual({ x: 850, y: 50, width: 50, height: 25 });
    const middle = cells[4];
    expect(middle.from).toEqual({ x: 150, y: 75, width: 100, height: 50 });
    expect(middle.to).toEqual({ x: 350, y: 75, width: 500, height: 50 });
  });

  it('shrinks the corners together when the side is smaller than they are', () => {
    const cells = nineSliceCells(drawn, NINE_SLICE_GUIDES, { x: 0.25, y: 1 });
    // 50 wide: the two 50 px corners take 25 each, the middle is gone.
    expect(cells).toHaveLength(6);
    expect(cells[0].to).toEqual({ x: 25, y: 50, width: 25, height: 25 });
    expect(cells[1].to).toEqual({ x: 50, y: 50, width: 25, height: 25 });
  });

  it('takes guides on the edge as no corner on that side', () => {
    const cells = nineSliceCells(
      drawn,
      { x: 0, y: 0, width: 1, height: 0.5 },
      { x: 2, y: 2 },
    );
    expect(cells.map(({ to }) => to)).toEqual([
      { x: 200, y: 100, width: 400, height: 150 },
      { x: 200, y: 250, width: 400, height: 50 },
    ]);
  });

  it('reads each place of the scaled picture from its cell (one pass, the GPU)', () => {
    for (const scale of [
      { x: 3, y: 1 },
      { x: 0.25, y: 1.7 },
    ]) {
      const { across, down } = nineSliceCuts(drawn, NINE_SLICE_GUIDES, scale);
      for (const { from, to } of nineSliceCells(
        drawn,
        NINE_SLICE_GUIDES,
        scale,
      )) {
        // A cell's middle reads its source's middle, its corner its corner.
        const x = slicedSource(across, to.x + to.width / 2);
        const y = slicedSource(down, to.y + to.height / 2);
        expect(x).toBeCloseTo(from.x + from.width / 2, 9);
        expect(y).toBeCloseTo(from.y + from.height / 2, 9);
        expect(slicedSource(across, to.x)).toBeCloseTo(from.x, 9);
      }
      // Past the drawn part, nothing.
      expect(slicedSource(across, across.to[0] - 0.01)).toBeNull();
      expect(slicedSource(across, across.to[3])).toBeNull();
    }
  });
});
