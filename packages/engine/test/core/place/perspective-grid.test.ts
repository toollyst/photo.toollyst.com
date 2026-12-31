import { describe, expect, it } from 'vitest';

import {
  cornersMap,
  envelopeMap,
  meshCorners,
} from '../../../src/core/place/envelope';
import {
  gridByCorner,
  gridWithCell,
  type PerspectiveGrid,
  perspectiveGridOf,
  perspectivePreset,
  planeLines,
  planePoint,
  planeQuad,
  rectOnPlane,
  WALL_CORNERS,
  wallCorners,
} from '../../../src/core/place/perspective-grid';
import { identityWarp } from '../../../src/core/place/placement';

const SIZE = { width: 1000, height: 800 };

/** Where the line through a and b meets the line through c and d. */
function meet(q: number[], a: number, b: number, c: number, d: number) {
  const [x1, y1, x2, y2] = [q[a * 2], q[a * 2 + 1], q[b * 2], q[b * 2 + 1]];
  const [x3, y3, x4, y4] = [q[c * 2], q[c * 2 + 1], q[d * 2], q[d * 2 + 1]];
  const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
  const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
  return { x: x1 + t * (x2 - x1), y: y1 + t * (y2 - y1) };
}

const close = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 3);
  expect(a.y).toBeCloseTo(b.y, 3);
};

describe('perspective grid', () => {
  const two = perspectivePreset(2, SIZE);

  it('runs a two-point wall’s level lines to its vanishing point', () => {
    const right = planeQuad(two, 'right', { x: 1, y: 0, width: 3, height: 2 });
    const left = planeQuad(two, 'left', { x: -4, y: 1, width: 3, height: 2 });
    expect(right && left).toBeTruthy();
    // Top and bottom edges meet at the wall's vanishing point.
    close(meet(right as number[], 0, 1, 3, 2), two.right as never);
    close(meet(left as number[], 0, 1, 3, 2), two.left);
    // Uprights stay upright in two-point.
    const q = right as number[];
    expect(q[0]).toBeCloseTo(q[6], 6);
    expect(q[2]).toBeCloseTo(q[4], 6);
  });

  it('meets both walls at the near corner, a cell a side there', () => {
    const right = planeQuad(two, 'right', { x: 0, y: 0, width: 1, height: 1 });
    const left = planeQuad(two, 'left', { x: -1, y: 0, width: 1, height: 1 });
    const [rx, ry] = (right as number[]).slice(6);
    const [lx, ly] = (left as number[]).slice(4, 6);
    close({ x: rx, y: ry }, two.origin);
    close({ x: lx, y: ly }, two.origin);
    // One cell up from the origin is a cell's pixels up.
    const [tx, ty] = (right as number[]).slice(0, 2);
    expect(tx).toBeCloseTo(two.origin.x, 6);
    expect(two.origin.y - ty).toBeCloseTo(two.cell, 6);
    // Across runs rightward on the canvas on both walls.
    expect((right as number[])[2]).toBeGreaterThan(rx);
    expect((left as number[])[6]).toBeLessThan(lx);
  });

  it('lays the floor between both vanishing points', () => {
    const floor = planeQuad(two, 'floor', { x: 1, y: 1, width: 2, height: 3 });
    expect(floor).toBeTruthy();
    const q = floor as number[];
    close(meet(q, 3, 2, 0, 1), two.right as never);
    close(meet(q, 3, 0, 2, 1), two.left);
  });

  it('reads a canvas point back as the plane’s cells', () => {
    const q = planeQuad(two, 'left', { x: -5, y: 2, width: 2, height: 1 });
    const back = planePoint(two, 'left', { x: q?.[0] ?? 0, y: q?.[1] ?? 0 });
    expect(back?.x).toBeCloseTo(-5, 6);
    expect(back?.y).toBeCloseTo(3, 6);
    // Above the horizon is no point of the floor.
    expect(planePoint(two, 'floor', { x: 500, y: 10 })).toBeNull();
  });

  it('slides a wall back along the floor', () => {
    const slid = planeQuad(
      two,
      'left',
      { x: -1, y: 0, width: 1, height: 1 },
      3,
    );
    const floor = planeQuad(two, 'floor', { x: 0, y: 0, width: 3, height: 1 });
    // The slid wall's near corner is three cells along the floor's x.
    close(
      { x: (slid as number[])[4], y: (slid as number[])[5] },
      { x: (floor as number[])[4], y: (floor as number[])[5] },
    );
  });

  it('keeps one-point’s facing plane flat and sends its side wall away', () => {
    const one = perspectivePreset(1, SIZE);
    const facing = planeQuad(one, 'left', { x: 0, y: 0, width: 4, height: 2 });
    expect(facing).toEqual([
      one.origin.x,
      one.origin.y - 2 * one.cell,
      one.origin.x + 4 * one.cell,
      one.origin.y - 2 * one.cell,
      one.origin.x + 4 * one.cell,
      one.origin.y,
      one.origin.x,
      one.origin.y,
    ]);
    const side = planeQuad(one, 'right', { x: 0, y: 0, width: 4, height: 2 });
    close(meet(side as number[], 0, 1, 3, 2), one.left);
    const floor = planeQuad(one, 'floor', { x: 0, y: 0, width: 4, height: 3 });
    close(meet(floor as number[], 3, 0, 2, 1), one.left);
  });

  it('meets three-point uprights at the vertical vanishing point', () => {
    const three = perspectivePreset(3, SIZE);
    const wall = planeQuad(three, 'right', { x: 1, y: 0, width: 2, height: 3 });
    close(meet(wall as number[], 3, 0, 2, 1), three.vertical as never);
    close(meet(wall as number[], 0, 1, 3, 2), three.right as never);
  });

  it('refuses what reaches behind the viewer', () => {
    // Toward the viewer from the origin, far enough, goes behind.
    expect(
      planeQuad(two, 'right', { x: -100, y: 0, width: 1, height: 1 }),
    ).toBeNull();
  });

  it('draws each plane’s lines a cell apart out to its extent', () => {
    const grid: PerspectiveGrid = { ...two, extent: 4 };
    for (const plane of ['left', 'right', 'floor'] as const) {
      const lines = planeLines(grid, plane);
      expect(lines).toHaveLength(10);
      expect(lines.flat().every(Number.isFinite)).toBe(true);
    }
    // The left wall runs to its vanishing point, leftward.
    const left = planeLines(grid, 'left');
    expect(Math.min(...left.map((line) => line[0]))).toBeLessThan(two.origin.x);
  });

  it('reads a grid as kept, refusing what is not one', () => {
    expect(perspectiveGridOf(two)).toEqual(two);
    expect(perspectiveGridOf({ ...two, cell: 0 })).toBeNull();
    expect(perspectiveGridOf({ ...two, points: 3 })).toBeNull();
    expect(perspectiveGridOf({ ...two, right: undefined })).toBeNull();
    expect(perspectiveGridOf('grid')).toBeNull();
    // One-point keeps no second vanishing point.
    expect(perspectiveGridOf({ ...two, points: 1 })).not.toHaveProperty(
      'right',
    );
  });
});

describe('perspective envelope', () => {
  const quad = [0.1, 0.2, 0.8, 0, 1, 1, 0, 0.9];

  it('sends the box’s corners to the quad, lines staying straight', () => {
    const map = cornersMap(quad);
    expect(map).not.toBeNull();
    const at = map as NonNullable<typeof map>;
    const [x0, y0] = at(0, 0);
    expect(x0).toBeCloseTo(0.1, 9);
    expect(y0).toBeCloseTo(0.2, 9);
    const [x, y] = at(1, 1);
    expect(x).toBeCloseTo(1, 9);
    expect(y).toBeCloseTo(1, 9);
    // The middle of the top edge is on the line between its corners.
    const [mx, my] = at(0.5, 0);
    const cross = (0.8 - 0.1) * (my - 0.2) - (0 - 0.2) * (mx - 0.1);
    expect(cross).toBeCloseTo(0, 9);
  });

  it('leaves the box alone at its own corners, and refuses a twisted quad', () => {
    expect(cornersMap([0, 0, 1, 0, 1, 1, 0, 1])).toBeNull();
    expect(cornersMap([0, 0, 1, 1, 1, 0, 0, 1])).toBeNull();
  });

  it('reads a mesh’s four corners as the envelope', () => {
    const mesh = identityWarp(3, 2);
    mesh.points[0] = 0.2;
    expect(meshCorners(mesh)).toEqual([0.2, 0, 1, 0, 1, 1, 0, 1]);
    expect(envelopeMap({ corners: quad }, 1)).not.toBeNull();
  });
});

describe('a grid fitted by its walls’ corners', () => {
  const size = { width: 1200, height: 800 };
  const near = (
    a: { x: number; y: number } | undefined,
    b: { x: number; y: number },
  ) => {
    expect(a?.x).toBeCloseTo(b.x, 3);
    expect(a?.y).toBeCloseTo(b.y, 3);
  };

  for (const points of [1, 2, 3] as const) {
    it(`of ${points} points: a corner goes where it is put, the others stay`, () => {
      const grid = { ...perspectivePreset(points, size), extent: 6 };
      const was = wallCorners(grid);
      if (!was) throw new Error('no walls');
      for (const corner of WALL_CORNERS) {
        // Off its place by a little, the way it can go alone.
        const flat = points < 3 && corner === 'top';
        const facing = points === 1 && corner.startsWith('left');
        const to = {
          x: was[corner].x + (flat ? 0 : 6),
          y: was[corner].y - (facing ? 0 : 5),
        };
        const next = gridByCorner(grid, corner, to);
        if (!next) throw new Error(`no grid by ${corner}`);
        const now = wallCorners(next);
        near(now?.[corner], to);
        expect(perspectiveGridOf(next)).toEqual(next);
        // The walls not touched stand as they did, but the upright they share.
        const other = corner.startsWith('left') ? 'rightFoot' : 'leftFoot';
        // The wall that faces us goes up and down with its foot.
        const along = points === 1 && corner === 'foot';
        if (points < 3 && !along) near(now?.[other], was[other]);
      }
    });
  }

  it('is no grid when a wall would open toward the eye', () => {
    const grid = { ...perspectivePreset(2, size), extent: 6 };
    const was = wallCorners(grid);
    if (!was) throw new Error('no walls');
    expect(
      gridByCorner(grid, 'rightTop', { x: was.rightTop.x, y: was.top.y - 90 }),
    ).toBeNull();
  });

  it('with larger cells its walls stay as large', () => {
    const grid = perspectivePreset(2, size);
    const larger = gridWithCell(grid, grid.cell * 2);
    const [a, b] = [wallCorners(grid), wallCorners(larger)];
    if (!a || !b) throw new Error('no walls');
    for (const corner of WALL_CORNERS) near(b[corner], a[corner]);
    expect(planeLines(larger, 'left').length).toBeLessThan(
      planeLines(grid, 'left').length,
    );
  });

  it('says which box of a plane a quad is, and that a flat one is none', () => {
    const grid = perspectivePreset(2, size);
    const rect = { x: 2, y: 3, width: 4, height: 2 };
    const quad = planeQuad(grid, 'right', rect);
    if (!quad) throw new Error('no quad');
    const back = rectOnPlane(grid, 'right', quad);
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(back?.[key]).toBeCloseTo(rect[key], 6);
    }
    expect(rectOnPlane(grid, 'left', quad)).toBeNull();
    expect(
      rectOnPlane(grid, 'right', [700, 300, 900, 300, 900, 400, 700, 400]),
    ).toBeNull();
  });
});
