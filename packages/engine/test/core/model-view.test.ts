import { describe, expect, it } from 'vitest';

import { gridOverPicture, modelView } from '../../src/core/model-view';
import type { Rect, Size } from '../../src/core/types';
import { objectView } from '../../src/selection/objects';

/*
 * What part of a picture a model with a square input looks at (RT-36):
 * never the whole picture squeezed past what the model takes, so its cells
 * stay as square in the picture's pixels as it allows.
 */

const WHOLE = { x: 0, y: 0, width: 1, height: 1 };

/** A view's size in the picture's pixels. */
const pixels = (view: Rect, { width, height }: Size) => ({
  width: view.width * width,
  height: view.height * height,
});

describe('modelView', () => {
  it('shows a picture no longer than the model stretches whole, as before', () => {
    for (const size of [
      { width: 1000, height: 1000 },
      { width: 3000, height: 2000 },
      { width: 2000, height: 1000 },
      { width: 900, height: 1600 },
    ]) {
      expect(modelView(WHOLE, size, { stretch: 2 })).toEqual(WHOLE);
    }
  });

  it('a long picture whole, widened round it until the model stretches it no more than it may', () => {
    const long = { width: 1080, height: 8100 };
    const view = modelView(WHOLE, long, { stretch: 2 });
    const seen = pixels(view, long);
    expect(seen.height).toBeCloseTo(8100, 6);
    expect(seen.width).toBeCloseTo(4050, 6);
    // Centred across it: what is past its edges is nothing.
    expect(view.x + view.width / 2).toBeCloseTo(0.5, 9);
    expect(view.y).toBeCloseTo(0, 9);
    // Square when it may not stretch at all.
    const square = pixels(modelView(WHOLE, long, { stretch: 1 }), long);
    expect(square.width).toBeCloseTo(square.height, 6);
    // Wide the other way.
    const wide = { width: 6000, height: 1000 };
    const across = modelView(WHOLE, wide, { stretch: 2 });
    expect(pixels(across, wide).height).toBeCloseTo(3000, 6);
    expect(across.y + across.height / 2).toBeCloseTo(0.5, 9);
  });

  it('a box, widened as little as it must, inside the picture where it fits', () => {
    const photo = { width: 1000, height: 1000 };
    // A tall box: 100 × 400 px, the model stretching it 4 times.
    const view = modelView(
      { x: 0.02, y: 0.3, width: 0.1, height: 0.4 },
      photo,
      { stretch: 2 },
    );
    expect(pixels(view, photo).width).toBeCloseTo(200, 6);
    expect(pixels(view, photo).height).toBeCloseTo(400, 6);
    // Moved, not cut, to stay on the picture.
    expect(view.x).toBe(0);
    expect(view.y).toBeCloseTo(0.3, 9);
    // A box the model takes as it is: just that box.
    const fits = { x: 0.2, y: 0.3, width: 0.3, height: 0.2 };
    const same = modelView(fits, photo, { stretch: 2 });
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(same[key]).toBeCloseTo(fits[key], 9);
    }
  });

  it('is the object model’s view with its room and its whole picture', () => {
    const long = { width: 1080, height: 8100 };
    const box = { x: 0.3176, y: 0.1926, width: 0.3657, height: 0.1012 };
    expect(modelView(box, long, { room: 0.25, whole: 0.6 })).toEqual(
      objectView(box, long),
    );
  });
});

describe('gridOverPicture', () => {
  it('keeps the cells over the picture of a grid over a view reaching past it', () => {
    // A 4 × 2 picture seen in a 4 × 4 square: a row of nothing above and below.
    const view = modelView(WHOLE, { width: 4, height: 2 }, { stretch: 1 });
    expect(view).toEqual({ x: 0, y: -0.5, width: 1, height: 2 });
    // Two planes of a 4 × 4 grid, each cell its row.
    const data = Float32Array.from({ length: 32 }, (_, i) =>
      i < 16 ? Math.floor(i / 4) : 10 + Math.floor((i - 16) / 4),
    );
    const kept = gridOverPicture(data, 2, 4, 4, view);
    expect(kept.width).toBe(4);
    expect(kept.height).toBe(2);
    expect(Array.from(kept.data)).toEqual([
      1, 1, 1, 1, 2, 2, 2, 2, 11, 11, 11, 11, 12, 12, 12, 12,
    ]);
    // A view that is the picture: as it was.
    const all = gridOverPicture(data, 2, 4, 4, WHOLE);
    expect(all).toEqual({ width: 4, height: 4, data });
  });
});
