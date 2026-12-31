import { describe, expect, it } from 'vitest';

import {
  distinctFaces,
  faceTiles,
  fromTile,
  isFilled,
  wholeInTile,
} from '../../src/model-worker/face-tiles';

const square = (x: number, y: number, size: number) => [
  { x, y },
  { x: x + size, y },
  { x: x + size, y: y + size },
  { x, y: y + size },
];

describe('looking for small faces in squares', () => {
  it('covers the picture with squares as large as its shorter side, then half that, half a square apart', () => {
    const all = faceTiles(1200, 1800);
    expect(all.slice(0, 2)).toEqual([
      { x: 0, y: 0, side: 1200 },
      { x: 0, y: 600, side: 1200 },
    ]);
    const tiles = all.slice(2);
    expect(tiles[0]).toEqual({ x: 0, y: 0, side: 600 });
    expect(new Set(tiles.map((t) => t.x))).toEqual(new Set([0, 300, 600]));
    expect(new Set(tiles.map((t) => t.y))).toEqual(
      new Set([0, 300, 600, 900, 1200]),
    );
    expect(tiles).toHaveLength(15);
  });

  it.each([
    [350, 700],
    [175, 350],
  ])('puts every face up to %i whole in a square of %i', (face, side) => {
    const [width, height] = [1000, 700];
    const tiles = faceTiles(width, height).filter((t) => t.side === side);
    for (let x = 0; x + face <= width; x += 37) {
      for (let y = 0; y + face <= height; y += 41) {
        const inside = tiles.some(
          (t) =>
            x >= t.x &&
            y >= t.y &&
            x + face <= t.x + t.side &&
            y + face <= t.y + t.side,
        );
        expect(inside, `${x},${y}`).toBe(true);
      }
    }
  });

  it('looks nowhere a face found already fills', () => {
    const tile = { x: 0, y: 0, side: 600 };
    expect(isFilled(tile, [square(0, 0, 0.5)], 1200, 1200)).toBe(true);
    expect(isFilled(tile, [square(0, 0, 0.3)], 1200, 1200)).toBe(false);
    expect(isFilled(tile, [square(0.5, 0.5, 0.5)], 1200, 1200)).toBe(false);
  });

  it('is the whole picture once when it is small', () => {
    expect(faceTiles(100, 100)).toEqual([
      { x: 0, y: 0, side: 50 },
      { x: 25, y: 0, side: 50 },
      { x: 50, y: 0, side: 50 },
      { x: 0, y: 25, side: 50 },
      { x: 25, y: 25, side: 50 },
      { x: 50, y: 25, side: 50 },
      { x: 0, y: 50, side: 50 },
      { x: 25, y: 50, side: 50 },
      { x: 50, y: 50, side: 50 },
    ]);
  });

  it('maps a face from its square to the picture, keeping what else a point has', () => {
    const face = [{ x: 0.5, y: 0.25, z: 3 }];
    expect(fromTile(face, { x: 300, y: 600, side: 600 }, 1200, 1800)).toEqual([
      { x: 0.5, y: 0.4166666666666667, z: 3 },
    ]);
  });

  it('keeps a face against a square’s edge only where the picture ends', () => {
    const tile = { x: 300, y: 0, side: 600 };
    expect(wholeInTile(square(0.3, 0.3, 0.2), tile, 1200, 1800)).toBe(true);
    // Cut by the square's left edge, inside the picture: a guess.
    expect(wholeInTile(square(0, 0.3, 0.2), tile, 1200, 1800)).toBe(false);
    // Against its top edge, the picture's top: whole.
    expect(wholeInTile(square(0.3, 0, 0.2), tile, 1200, 1800)).toBe(true);
  });

  it('counts a face found in several squares once', () => {
    const a = square(0.4, 0.3, 0.1);
    const again = square(0.41, 0.31, 0.1);
    const b = square(0.7, 0.6, 0.1);
    expect(distinctFaces([a, again, b])).toEqual([a, b]);
  });
});
