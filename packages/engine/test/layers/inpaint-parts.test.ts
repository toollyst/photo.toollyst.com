import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  FILLED,
  fillParts,
  holeOfAlpha,
  holeOnSquare,
} from '../../src/layers/inpaint/parts';
import { valuesIn } from '../../src/retouch/pixels';
import { boxHole } from '../retouch/helpers';

/*
 * What Content-Aware Fill and Remove fill, the same for both engines: the
 * hole from the mask, its parts, and where the hole falls on the remove
 * model's square.
 */

type Settings = Parameters<typeof fillParts>[3];

const TEXTURE: Settings = {
  fill: 'texture',
  around: 2,
  sampling: 'auto',
  samplingStrokes: [],
};
const MODEL: Settings = { ...TEXTURE, fill: 'model' };

const count = (cells: ArrayLike<number>) =>
  Array.from(cells).reduce((sum, v) => sum + v, 0);

describe('holeOfAlpha', () => {
  it('fills past the faint edge, unrounded or not', () => {
    expect([...holeOfAlpha([0, FILLED, FILLED + 0.01, 128, 255])]).toEqual([
      0, 0, 1, 1, 1,
    ]);
  });
});

describe('fillParts', () => {
  it('fills nothing without a hole', () => {
    expect(fillParts(new Uint8Array(100), 10, 10, TEXTURE)).toEqual([]);
  });

  it('refuses a hole over half the picture', () => {
    const hole = boxHole(10, 10, { x: 0, y: 0, width: 10, height: 6 });
    expect(() => fillParts(hole, 10, 10, TEXTURE)).toThrow(/too large/);
  });

  it('fills the whole hole at once from round it, by texture', () => {
    const hole = boxHole(100, 80, { x: 40, y: 30, width: 10, height: 8 });
    const extra = boxHole(100, 80, { x: 70, y: 60, width: 4, height: 4 });
    for (let i = 0; i < hole.length; i++) hole[i] |= extra[i];
    const parts = fillParts(hole, 100, 80, TEXTURE);
    expect(parts).toHaveLength(1);
    const [{ area, own }] = parts;
    // The hole's box, twice its longer side more each way, cut to the picture.
    expect(area).toEqual({ x: 0, y: 0, width: 100, height: 80 });
    expect(count(own)).toBe(count(hole));
  });

  it('fills each thing on its own, on a square round it, by the model', () => {
    const hole = boxHole(200, 160, { x: 40, y: 30, width: 10, height: 8 });
    const extra = boxHole(200, 160, { x: 150, y: 120, width: 6, height: 6 });
    for (let i = 0; i < hole.length; i++) hole[i] |= extra[i];
    const parts = fillParts(hole, 200, 160, MODEL);
    expect(parts).toHaveLength(2);
    for (const { area, own } of parts) {
      expect(area.width).toBe(area.height);
      expect(area.x).toBeGreaterThanOrEqual(0);
      expect(area.y).toBeGreaterThanOrEqual(0);
      expect(area.x + area.width).toBeLessThanOrEqual(200);
      expect(area.y + area.height).toBeLessThanOrEqual(160);
      expect(count(own)).toBeGreaterThan(0);
    }
    expect(count(parts[0].own) + count(parts[1].own)).toBe(count(hole));
  });

  it('gives the same parts of a hole told only in a box it is in', () => {
    const hole = boxHole(200, 160, { x: 40, y: 30, width: 10, height: 8 });
    const extra = boxHole(200, 160, { x: 150, y: 120, width: 6, height: 6 });
    for (let i = 0; i < hole.length; i++) hole[i] |= extra[i];
    const whole = { x: 0, y: 0, width: 200, height: 160 };
    const within = { x: 30, y: 20, width: 140, height: 120 };
    const told = valuesIn({ box: whole, values: hole }, within);
    for (const settings of [TEXTURE, MODEL]) {
      expect(fillParts(told, 200, 160, settings, within)).toEqual(
        fillParts(hole, 200, 160, settings),
      );
    }
    // Each part says where its pixels are on the picture.
    const [{ area, box, own }] = fillParts(hole, 200, 160, TEXTURE);
    expect(box).toEqual({ x: 40, y: 30, width: 116, height: 96 });
    for (let y = 0; y < area.height; y++) {
      for (let x = 0; x < area.width; x++) {
        const inside =
          x + area.x >= box.x &&
          x + area.x < box.x + box.width &&
          y + area.y >= box.y &&
          y + area.y < box.y + box.height;
        if (!inside) expect(own[y * area.width + x]).toBe(0);
      }
    }
    expect(
      fillParts(new Uint8Array(140 * 120), 200, 160, TEXTURE, within),
    ).toEqual([]);
  });
});

/** A canvas whose painted alpha is `alpha` (the canvas's size), whatever is drawn. */
function paintedAs(alpha: Uint8Array) {
  return class {
    constructor(
      readonly width: number,
      readonly height: number,
    ) {}
    getContext() {
      const none = () => {};
      return {
        beginPath: none,
        arc: none,
        fill: none,
        moveTo: none,
        lineTo: none,
        stroke: none,
        getImageData: (x: number, y: number, w: number, h: number) => {
          const data = new Uint8ClampedArray(w * h * 4);
          for (let j = 0; j < h; j++) {
            for (let i = 0; i < w; i++) {
              data[(j * w + i) * 4 + 3] = alpha[(y + j) * this.width + x + i];
            }
          }
          return { data };
        },
      };
    }
  };
}

describe('fillParts sampling', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keeps the fill off what it may not sample, in the area only', () => {
    const width = 120;
    const height = 90;
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) >>> 0;
      return seed / 2 ** 32;
    };
    for (const stroke of [
      { x: 40, y: 30, width: 25, height: 20 },
      { x: 60, y: 45, width: 45, height: 40 },
      { x: 2, y: 3, width: 20, height: 10 },
    ]) {
      // Painted unevenly in the box the stroke reaches, the rest never.
      const alpha = new Uint8Array(width * height);
      for (let y = stroke.y; y < stroke.y + stroke.height; y++) {
        for (let x = stroke.x; x < stroke.x + stroke.width; x++) {
          alpha[y * width + x] = Math.floor(random() * 256);
        }
      }
      const corners = [
        [stroke.x, stroke.y],
        [stroke.x + stroke.width - 1, stroke.y + stroke.height - 1],
      ].flatMap(([x, y]) => [(x + 0.5) / width, (y + 0.5) / height]);
      vi.stubGlobal('OffscreenCanvas', paintedAs(alpha));
      const hole = boxHole(width, height, {
        x: 50,
        y: 40,
        width: 8,
        height: 6,
      });
      for (const sampling of ['include', 'exclude'] as const) {
        const [{ area, avoid }] = fillParts(hole, width, height, {
          ...TEXTURE,
          around: 1,
          sampling,
          samplingStrokes: [{ erase: false, size: 1, points: corners }],
        });
        expect(avoid).toBeDefined();
        let seen = 0;
        for (let y = 0; y < area.height; y++) {
          for (let x = 0; x < area.width; x++) {
            const painted = alpha[(y + area.y) * width + x + area.x] > 127;
            if (painted) seen++;
            expect(avoid?.[y * area.width + x]).toBe(
              painted === (sampling === 'exclude') ? 1 : 0,
            );
          }
        }
        // Only painting all apart from the hole is left out of its area.
        if (sampling === 'include' || stroke.x > 30) {
          expect(seen).toBeGreaterThan(0);
        }
      }
    }
  });
});

describe('holeOnSquare', () => {
  it('is empty without a hole and whole for a hole everywhere', () => {
    expect(count(holeOnSquare(new Uint8Array(300 * 200), 300, 200, 64))).toBe(
      0,
    );
    expect(
      count(holeOnSquare(new Uint8Array(300 * 200).fill(1), 300, 200, 64)),
    ).toBe(64 * 64);
  });

  it('marks every cell a pixel of the hole touches, at the edges too', () => {
    const width = 1000;
    const height = 700;
    const hole = new Uint8Array(width * height);
    hole[0] = 1;
    hole[height * width - 1] = 1;
    const square = holeOnSquare(hole, width, height, 512);
    expect(square[0]).toBe(1);
    expect(square[512 * 512 - 1]).toBe(1);
    // A pixel 1.95 cells wide and 1.37 tall touches two cells each way at most.
    expect(count(square)).toBeLessThanOrEqual(8);
  });

  it('grows a hole on a smaller picture to every cell it covers', () => {
    const hole = boxHole(100, 100, { x: 10, y: 20, width: 5, height: 5 });
    const square = holeOnSquare(hole, 100, 100, 512);
    // Each pixel is 5.12 cells: the hole covers cells 51–76 one way, 102–127 the other.
    for (let y = 0; y < 512; y++) {
      for (let x = 0; x < 512; x++) {
        const inside = x >= 51 && x <= 76 && y >= 102 && y <= 127;
        expect(square[y * 512 + x], `${x}, ${y}`).toBe(inside ? 1 : 0);
      }
    }
  });
});
