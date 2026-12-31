import { describe, expect, it } from 'vitest';

import { drawnBox, grownBox } from '../../../src/render/screen/drawn';

/** A clear width × height picture with the given pixels drawn. */
function picture(width: number, height: number, drawn: [number, number][]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (const [x, y] of drawn) data[(y * width + x) * 4 + 3] = 1;
  return data;
}

describe('drawnBox', () => {
  it('is null when nothing is drawn', () => {
    expect(drawnBox(picture(4, 3, []), 4, 3)).toBeNull();
  });

  it('is the box around every pixel that is not clear', () => {
    const data = picture(10, 8, [
      [2, 5],
      [6, 1],
      [4, 3],
    ]);
    expect(drawnBox(data, 10, 8)).toEqual({ x: 2, y: 1, width: 5, height: 5 });
  });

  it('grows a small box to the least share, centered on what is drawn', () => {
    const data = picture(100, 100, [[50, 50]]);
    expect(drawnBox(data, 100, 100, 0.05)).toEqual({
      x: 48,
      y: 48,
      width: 5,
      height: 5,
    });
  });

  it('keeps a grown box inside the picture', () => {
    const data = picture(100, 100, [[0, 99]]);
    expect(drawnBox(data, 100, 100, 0.05)).toEqual({
      x: 0,
      y: 95,
      width: 5,
      height: 5,
    });
  });
});

describe('grownBox', () => {
  const frame = { width: 200, height: 100 };

  it('grows a box found elsewhere (the GPU’s) as drawnBox grows its own', () => {
    const data = new Uint8ClampedArray(frame.width * frame.height * 4);
    for (const [x, y] of [
      [120, 3],
      [123, 4],
    ]) {
      data[(y * frame.width + x) * 4 + 3] = 255;
    }
    const found = { x: 120, y: 3, width: 4, height: 2 };
    expect(grownBox(found, frame, 0.05)).toEqual(
      drawnBox(data, frame.width, frame.height, 0.05),
    );
    expect(grownBox(found, frame, 0.05)).toEqual({
      x: 117,
      y: 2,
      width: 10,
      height: 5,
    });
  });

  it('leaves a box at least that large as it is', () => {
    const box = { x: 10, y: 20, width: 50, height: 30 };
    expect(grownBox(box, frame, 0.05)).toEqual(box);
    expect(grownBox(box, frame, 0)).toEqual(box);
  });

  it('never grows past the frame', () => {
    expect(grownBox({ x: 0, y: 0, width: 1, height: 1 }, frame, 2)).toEqual({
      x: 0,
      y: 0,
      ...frame,
    });
  });
});
