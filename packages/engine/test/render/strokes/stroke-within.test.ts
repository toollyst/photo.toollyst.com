import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/render/mask/area', () => ({}));
vi.mock('../../../src/render/strokes/stroke-canvas', () => ({}));

import { layStroke } from '../../../src/brush/paint';
import {
  cutToWithin,
  mixWithin,
  paintedOnly,
} from '../../../src/render/strokes/stroke-within';

describe('paint kept inside a selection', () => {
  it('goes as far as that covers', () => {
    const painted = {
      x: 5,
      y: 6,
      width: 3,
      height: 1,
      data: new Float32Array([1, 0, 0, 1, 0.5, 0, 0, 0.5, 1, 1, 1, 1]),
    };
    const asked: unknown[] = [];
    cutToWithin(painted, (box) => {
      asked.push([box.x, box.y, box.width, box.height]);
      return new Uint8ClampedArray([255, 51, 0]);
    });
    expect(asked).toEqual([[5, 6, 3, 1]]);
    expect([...painted.data].map((n) => Math.round(n * 1000) / 1000)).toEqual([
      1, 0, 0, 1, 0.1, 0, 0, 0.1, 0, 0, 0, 0,
    ]);
  });

  it('leaves what was there past it, what was mixed in it', () => {
    const was = new Uint8ClampedArray([
      0, 0, 255, 255, 0, 0, 255, 255, 9, 9, 9, 0, 0, 0, 255, 255,
    ]);
    const now = new Uint8ClampedArray([
      255, 0, 0, 255, 255, 0, 0, 255, 255, 0, 0, 200, 255, 0, 0, 255,
    ]);
    mixWithin(now, was, new Uint8ClampedArray([255, 0, 255, 51]));
    expect([...now.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...now.slice(4, 8)]).toEqual([0, 0, 255, 255]);
    expect([...now.slice(8, 12)]).toEqual([255, 0, 0, 200]);
    expect([...now.slice(12)]).toEqual([51, 0, 204, 255]);
  });
});

describe('paint where what is clear is locked', () => {
  it('colors what is painted, each pixel covered as much as before', () => {
    // Bare, half painted blue, painted blue.
    const layer = new Uint8ClampedArray([
      0, 0, 0, 0, 0, 0, 255, 128, 0, 0, 255, 255,
    ]);
    const back = paintedOnly(layer, 255);
    // Red, half of it.
    const data = new Float32Array(12);
    for (let i = 0; i < 3; i++) data.set([0.5, 0, 0, 0.5], i * 4);
    layStroke(
      layer,
      3,
      { x: 0, y: 0, width: 3, height: 1, data },
      'normal',
      false,
    );
    back(layer);
    expect([layer[3], layer[7], layer[11]]).toEqual([0, 128, 255]);
    for (const at of [4, 8]) {
      expect(layer[at]).toBeGreaterThan(126);
      expect(layer[at]).toBeLessThan(129);
      expect(layer[at + 2]).toBeGreaterThan(126);
      expect(layer[at + 2]).toBeLessThan(129);
    }
  });
});
