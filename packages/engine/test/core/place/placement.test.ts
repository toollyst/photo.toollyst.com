import { describe, expect, it } from 'vitest';
import { normalizeAreaShape } from '../../../src/core/area/area';
import { boxToImage, imageToBox } from '../../../src/core/path/vector-path';
import { applyAffine } from '../../../src/core/place/affine';
import { clampPlacement, clampRect } from '../../../src/core/place/geometry';
import {
  applyHomography,
  cornersOnImage,
  flipPlacement,
  invertHomography,
  isConvexQuad,
  moveCorner,
  normalizeWarp,
  pictureMap,
  placeContext,
  placementAffine,
  placementBounds,
  placementHits,
  placementSvg,
  refitPlacement,
  squareToQuad,
  warpPoint,
  warpStyle,
  withCorners,
  withWarp,
} from '../../../src/core/place/placement';
import type { Placement } from '../../../src/core/types';
import { MASK_PROPS } from '../../../src/layers/mask';
import { normalizeValue, prop } from '../../../src/schema';

const image = { width: 800, height: 500 };
const box: Placement = { x: 0.2, y: 0.3, width: 0.4, height: 0.3, rotation: 0 };

const close = (a: number[], b: number[], digits = 6) => {
  expect(a).toHaveLength(b.length);
  a.forEach((n, i) => {
    expect(n).toBeCloseTo(b[i], digits);
  });
};

describe('placement: size', () => {
  it('takes a hairline rule, kept on the image', () => {
    const rule = { x: 0, y: 0.5, width: 1, height: 0.003, rotation: 0 };
    expect(clampPlacement(rule)).toEqual(rule);
    // At least a pixel of the largest canvas: 1 px on 8 100 px is kept.
    expect(clampPlacement({ ...rule, height: 0 }).height).toBe(1 / 16384);
    expect(clampPlacement({ ...rule, height: 1 / 8100 }).height).toBe(1 / 8100);
    // Anywhere, past the edges too, as Photoshop keeps a layer off the canvas.
    expect(clampPlacement({ ...rule, y: 1 }).y).toBe(1);
    expect(clampPlacement({ ...rule, y: -1 }).y).toBe(-1);
  });
});

describe('rect: size', () => {
  // A selection, a crop or a mask's rect as thin as Photoshop takes: a pixel.
  const row = { x: 0.05, y: 0.5, width: 0.9, height: 8 / 8100 };
  it('takes an 8 px row of an 8 100 px canvas, and at least a pixel of the largest', () => {
    expect(clampRect(row)).toEqual(row);
    expect(clampRect({ ...row, height: 0 }).height).toBe(1 / 16384);
    expect(
      normalizeValue(prop.rect({ label: 'Area', default: row }), row),
    ).toEqual(row);
  });
  it('keeps a radial area as small', () => {
    for (const kind of ['rect', 'ellipse', 'radial']) {
      const area = normalizeAreaShape({ kind, rect: row, feather: 0 });
      expect(area && 'rect' in area && area.rect.height).toBe(8 / 8100);
    }
  });
});

describe('rect: a mask’s', () => {
  it('is where the selection it was made of is, past the picture too', () => {
    const { maskArea } = MASK_PROPS;
    for (const rect of [
      { x: -0.2, y: 0.1, width: 0.5, height: 0.5 },
      // A sliver of it left on the picture, and none.
      { x: -0.497, y: 0, width: 0.5, height: 1 },
      { x: 1.2, y: 0, width: 0.5, height: 1 },
      { x: -10, y: -10, width: 30, height: 30 },
    ]) {
      expect(normalizeValue(maskArea, rect)).toEqual(rect);
    }
  });
});

describe('placement: mirror and slant', () => {
  it('keeps older boxes exactly as they were', () => {
    expect(clampPlacement(box)).toEqual(box);
    expect(
      clampPlacement({
        ...box,
        flipX: false,
        skewX: 0,
        corners: [0, 0, 1, 0, 1, 1, 0, 1],
        warp: normalizeWarp({
          columns: 2,
          rows: 2,
          points: [0, 0, 1, 0, 0, 1, 1, 1],
        }),
      }),
    ).toEqual(box);
    // The prop's value check keeps what is set, and drops what is broken.
    const spec = prop.transform({ label: 'Placement', default: box });
    expect(
      normalizeValue(spec, { ...box, flipY: true, skewX: 200, corners: [1] }),
    ).toEqual({ ...box, flipY: true, skewX: 89.99 });
  });

  it('turns, slants and mirrors about the middle of the box', () => {
    const middle = boxToImage(
      { x: 0.5, y: 0.5 },
      { ...box, flipX: true, skewX: 30, rotation: 40 },
      image,
    );
    close([middle.x, middle.y], [0.4, 0.45]);
    // Mirrored: the box's left edge is drawn on the right.
    const left = boxToImage({ x: 0, y: 0.5 }, { ...box, flipX: true }, image);
    close([left.x, left.y], [0.6, 0.45]);
    // Slanted 45° across: the bottom moves right by half the height.
    const bottom = boxToImage({ x: 0.5, y: 1 }, { ...box, skewX: 45 }, image);
    close([bottom.x * image.width, bottom.y], [320 + 75, 0.6]);
  });

  it('goes back and forth between the box and the image', () => {
    const turned: Placement = {
      ...box,
      rotation: -35,
      skewX: 20,
      skewY: -10,
      flipX: true,
      flipY: true,
    };
    for (const point of [
      { x: 0, y: 0 },
      { x: 1, y: 0.25 },
      { x: 0.3, y: 0.9 },
    ]) {
      const back = imageToBox(boxToImage(point, turned, image), turned, image);
      close([back.x, back.y], [point.x, point.y], 4);
    }
  });

  it('draws on a canvas and in SVG as the box maps', () => {
    const turned: Placement = { ...box, rotation: 25, skewY: 15, flipY: true };
    let m: number[] = [];
    placeContext(
      { transform: (...args: number[]) => (m = args) },
      turned,
      image,
    );
    // (±w/2, ±h/2) in the canvas lands where the box's corners do.
    const w = box.width * image.width;
    const h = box.height * image.height;
    const corner = applyAffine(placementAffine(turned, image), 1, 1);
    close(
      [
        m[0] * (w / 2) + m[2] * (h / 2) + m[4],
        m[1] * (w / 2) + m[3] * (h / 2) + m[5],
      ],
      corner,
    );
    expect(placementSvg(turned, 10, 20, String)).toBe(
      'translate(10 20) rotate(25) skewY(15) scale(1 -1)',
    );
  });

  it('flips about a line: twice is where it started', () => {
    const turned: Placement = { ...box, rotation: 30, skewX: 12 };
    const once = flipPlacement(turned, 'horizontal', 0.5);
    expect(once).toMatchObject({ rotation: -30, skewX: -12, flipX: true });
    close([once.x], [1 - box.x - box.width]);
    // Every point of the box lands mirrored across the middle of the image.
    const before = boxToImage({ x: 0.2, y: 0.7 }, turned, image);
    const after = boxToImage({ x: 0.2, y: 0.7 }, once, image);
    close([after.x, after.y], [1 - before.x, before.y]);
    const twice = flipPlacement(once, 'horizontal', 0.5);
    expect(twice).toMatchObject({ rotation: 30, skewX: 12 });
    expect(twice.flipX).toBeUndefined();
    close([twice.x, twice.y], [turned.x, turned.y]);
    const down = flipPlacement(turned, 'vertical', 0.45);
    const below = boxToImage({ x: 0.9, y: 0.1 }, down, image);
    const above = boxToImage({ x: 0.9, y: 0.1 }, turned, image);
    close([below.x, below.y], [above.x, 0.9 - above.y]);
  });

  it('hits what is drawn, and bounds it', () => {
    const slanted: Placement = { ...box, skewX: 45 };
    // Past the box's right edge at the bottom: the slant reaches there.
    expect(placementHits(slanted, { x: 0.68, y: 0.58 }, image)).toBe(true);
    expect(placementHits(box, { x: 0.68, y: 0.58 }, image)).toBe(false);
    const bounds = placementBounds(slanted, image);
    close([bounds.x, bounds.width], [(160 - 75) / 800, (320 + 150) / 800]);
  });
});

describe('placement: perspective', () => {
  it('maps the unit square onto a quad and back', () => {
    const quad = [10, 20, 200, 0, 220, 180, 0, 150];
    const h = squareToQuad(quad);
    expect(h).not.toBeNull();
    if (!h) return;
    close(applyHomography(h, 0, 0), [10, 20]);
    close(applyHomography(h, 1, 0), [200, 0]);
    close(applyHomography(h, 1, 1), [220, 180]);
    close(applyHomography(h, 0, 1), [0, 150]);
    const inverse = invertHomography(h);
    expect(inverse).not.toBeNull();
    if (!inverse) return;
    const [x, y] = applyHomography(h, 0.3, 0.6);
    close(applyHomography(inverse, x, y), [0.3, 0.6]);
    // A parallelogram is an affine map: straight halves.
    const flat = squareToQuad([0, 0, 2, 0, 3, 1, 1, 1]);
    close(flat ? applyHomography(flat, 0.5, 0.5) : [], [1.5, 0.5]);
    expect(squareToQuad([0, 0, 1, 1, 2, 2, 3, 3])).toBeNull();
  });

  it('tells a quad that bulges out from a bow tie', () => {
    expect(isConvexQuad([0, 0, 1, 0, 1, 1, 0, 1])).toBe(true);
    expect(isConvexQuad([0, 0, 1, 0, 0, 1, 1, 1])).toBe(false);
    expect(isConvexQuad([0, 0, 1, 0, 0.2, 0.2, 0, 1])).toBe(false);
  });

  it('puts the corners where asked and fits the box around them', () => {
    const turned: Placement = { ...box, rotation: 20 };
    const points = [0.1, 0.1, 0.7, 0.2, 0.65, 0.8, 0.15, 0.7];
    const placed = withCorners(turned, points, image);
    expect(placed).not.toBeNull();
    if (!placed) return;
    expect(placed.rotation).toBe(20);
    close(cornersOnImage(placed, image), points, 4);
    const map = pictureMap(placed, image);
    close(map(1, 1), [0.65 * 800, 0.8 * 500], 1);
    // The box is the turned box around the quad: its corners touch every side.
    const corners = placed.corners ?? [];
    expect(Math.min(...corners.filter((_, i) => i % 2 === 0))).toBeCloseTo(
      0,
      4,
    );
    expect(Math.max(...corners.filter((_, i) => i % 2 === 1))).toBeCloseTo(
      1,
      4,
    );
    // A bow tie is refused.
    expect(
      withCorners(turned, [0.1, 0.1, 0.7, 0.2, 0.15, 0.7, 0.65, 0.8], image),
    ).toBeNull();
  });

  it('drags one corner, the others staying', () => {
    const moved = moveCorner(box, 2, { x: 0.7, y: 0.75 }, image);
    expect(moved).not.toBeNull();
    if (!moved) return;
    close(
      cornersOnImage(moved, image),
      [0.2, 0.3, 0.6, 0.3, 0.7, 0.75, 0.2, 0.6],
      4,
    );
  });

  it('keeps what shows when the box is fitted again', () => {
    const loose: Placement = {
      ...box,
      rotation: 15,
      skewX: 10,
      flipX: true,
      corners: [-0.2, 0.1, 1.3, -0.1, 1, 1.2, 0.1, 0.9],
    };
    const fitted = refitPlacement(loose, image);
    const a = pictureMap(loose, image);
    const b = pictureMap(fitted, image);
    for (const [s, t] of [
      [0, 0],
      [0.4, 0.8],
      [1, 1],
    ]) {
      close(b(s, t), a(s, t), 2);
    }
  });
});

describe('placement: warp', () => {
  it('passes through every point, and a flat mesh changes nothing', () => {
    const mesh = warpStyle('arc', 60);
    for (let j = 0; j < mesh.rows; j++) {
      for (let i = 0; i < mesh.columns; i++) {
        const at = (j * mesh.columns + i) * 2;
        close(warpPoint(mesh, i / (mesh.columns - 1), j / (mesh.rows - 1)), [
          mesh.points[at],
          mesh.points[at + 1],
        ]);
      }
    }
    const flat = { columns: 4, rows: 3, points: [] as number[] };
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 4; i++) flat.points.push(i / 3, j / 2);
    }
    close(warpPoint(flat, 0.37, 0.81), [0.37, 0.81]);
    expect(normalizeWarp(flat)).toBeUndefined();
  });

  it('bends a two by two mesh as a plain four-corner map', () => {
    const mesh = { columns: 2, rows: 2, points: [0, 0, 1, 0.2, 0, 1, 1, 0.8] };
    // Halfway along the top: halfway between its two corners.
    close(warpPoint(mesh, 0.5, 0), [0.5, 0.1]);
    close(warpPoint(mesh, 0.5, 0.5), [0.5, 0.5]);
  });

  it('fits the box to the bent picture, and comes off again', () => {
    const bent = withWarp(box, warpStyle('arc', 100), image);
    expect(bent?.warp).toBeDefined();
    if (!bent) return;
    // The arc lifts the picture: the box grows up to hold it.
    expect(bent.y).toBeLessThan(box.y);
    const a = pictureMap({ ...box, warp: warpStyle('arc', 100) }, image);
    close(pictureMap(bent, image)(0.5, 0), a(0.5, 0), 2);
    expect(withWarp(bent, null, image).warp).toBeUndefined();
  });

  it('comes off back to the box it grew from, and another replaces it', () => {
    const near = (a: Placement, b: Placement) => {
      for (const key of ['x', 'y', 'width', 'height', 'rotation'] as const) {
        // The frame is kept to five places: well under a pixel.
        expect(a[key]).toBeCloseTo(b[key], 4);
      }
    };
    for (const from of [box, { ...box, rotation: 30, skewX: 10 }]) {
      const once = withWarp(from, warpStyle('arc', -9), image);
      const twice = withWarp(once, warpStyle('arc', -14), image);
      // Kept and read back as a document does.
      const read = { ...twice, warp: normalizeWarp(twice.warp) };
      near(withWarp(read, null, image), from);
      const fresh = withWarp(from, warpStyle('arc', -14), image);
      near(twice, fresh);
      expect(twice.warp?.points).toEqual(fresh.warp?.points);
    }
  });
});
