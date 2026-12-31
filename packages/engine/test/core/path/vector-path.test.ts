import { describe, expect, it } from 'vitest';

import {
  boxToImage,
  imageToBox,
  mapPath,
  normalizePath,
  pathExtent,
  pathInto,
} from '../../../src/core/path/vector-path';
import { MASK_PROPS } from '../../../src/layers/mask';
import { normalizeValue, prop } from '../../../src/schema';

describe('vector paths', () => {
  it('keep what is valid of a path, and nothing when nothing is', () => {
    expect(normalizePath('no')).toBeNull();
    expect(normalizePath([{ closed: true, points: [] }])).toBeNull();
    expect(
      normalizePath([
        {
          closed: 1,
          points: [
            { x: 0.123456789, y: 0, in: null, out: { x: 1, y: 'a' } },
            { x: 'bad', y: 0 },
            { x: 99, y: 0.5, out: { x: 0.2, y: 0.2 } },
          ],
        },
      ]),
    ).toEqual([
      {
        closed: false,
        points: [
          { x: 0.12346, y: 0 },
          { x: 4, y: 0.5, out: { x: 0.2, y: 0.2 } },
        ],
      },
    ]);
  });

  it('of the whole picture are read as far past it as they are, as a crop leaves them', () => {
    const path = [
      {
        closed: true,
        points: [
          { x: 0.5, y: -4.76, out: { x: 12.5, y: -30 } },
          { x: 5.800003, y: 0.333333 },
          { x: 0.123457, y: 6.65 },
        ],
      },
    ];
    expect(normalizePath(path, 'anywhere')).toEqual(path);
    // A layer's mask is read so; a path in its layer's box stays near it.
    expect(normalizeValue(MASK_PROPS.maskPath, path)).toEqual(path);
    const inBox = prop.path({ label: 'Path', default: [] });
    expect(normalizeValue(inBox, path)).toEqual(normalizePath(path));
    expect(normalizePath(path)?.[0].points[0].y).toBe(-3);
  });

  it('fit into a box: its extent becomes 0–1', () => {
    const path = [
      {
        closed: true,
        points: [
          { x: 0.2, y: 0.4 },
          { x: 0.6, y: 0.4, out: { x: 0.6, y: 0.8 } },
        ],
      },
    ];
    const extent = pathExtent(path);
    expect(extent.x).toBeCloseTo(0.2);
    expect(extent.y).toBeCloseTo(0.4);
    expect(extent.width).toBeCloseTo(0.4);
    expect(extent.height).toBeCloseTo(0.4);
    expect(pathInto(path, extent)).toEqual([
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0, out: { x: 1, y: 1 } },
        ],
      },
    ]);
  });

  it('go from a turned box to the image and back', () => {
    const box = { x: 0.2, y: 0.3, width: 0.4, height: 0.2, rotation: 90 };
    const image = { width: 1000, height: 500 };
    // The box's top right corner, turned a quarter clockwise.
    const corner = boxToImage({ x: 1, y: 0 }, box, image);
    expect(corner.x).toBeCloseTo(0.45);
    expect(corner.y).toBeCloseTo(0.8);
    const back = imageToBox(corner, box, image);
    expect(back.x).toBeCloseTo(1);
    expect(back.y).toBeCloseTo(0);
  });

  it('map every point with its curve handles, keeping corners corners', () => {
    const path = [
      {
        closed: false,
        points: [
          { x: 0, y: 0, out: { x: 0.5, y: 0 } },
          { x: 1, y: 1, in: { x: 1, y: 0.5 } },
          { x: 2, y: 1 },
        ],
      },
    ];
    expect(mapPath(path, ({ x, y }) => ({ x: x * 10, y: y + 1 }))).toEqual([
      {
        closed: false,
        points: [
          { x: 0, y: 1, out: { x: 5, y: 1 } },
          { x: 10, y: 2, in: { x: 10, y: 1.5 } },
          { x: 20, y: 2 },
        ],
      },
    ]);
  });
});
