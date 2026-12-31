import { describe, expect, it } from 'vitest';
import {
  type FaceCells,
  type FlatFaces,
  isConvex,
  shownCells,
} from '../../src/core/face-cells';
import type { Affine } from '../../src/core/place/affine';
import { layerSchema } from '../../src/layers/define';
import { placeTransform } from '../../src/layers/paint-ops';
import { shape } from '../../src/layers/shape/spec';
import { shapeVector } from '../../src/layers/shape/vector';
import { normalizeProps } from '../../src/schema';

type XY = [number, number];

/** Faces given as their loops. */
function flat(faces: XY[][][]): FlatFaces {
  const points: number[] = [];
  const loops = [0];
  const ends = [0];
  for (const face of faces) {
    for (const loop of face) {
      points.push(...loop.flat());
      loops.push(points.length / 2);
    }
    ends.push(loops.length - 1);
  }
  return {
    points: Float64Array.from(points),
    loops: Int32Array.from(loops),
    faces: Int32Array.from(ends),
  };
}

/** A 3D shape's faces on a picture, as they are laid. */
function solid(given: Record<string, unknown>, width: number, height: number) {
  const props = normalizeProps(layerSchema(shape), given);
  const { marks } = shapeVector.draw(props, { width, height });
  const [a, b, c, d, e, f] = placeTransform(props.placement as never, {
    width,
    height,
  }) as Affine;
  return flat(
    marks.map((mark) => {
      const loops: XY[][] = [];
      const at = (x: number, y: number): XY => [
        a * x + c * y + e,
        b * x + d * y + f,
      ];
      mark.trace({
        moveTo: (x: number, y: number) => loops.push([at(x, y)]),
        lineTo: (x: number, y: number) => loops.at(-1)?.push(at(x, y)),
        closePath: () => {},
      } as never);
      return loops;
    }),
  );
}

const boxesOf = (cells: FaceCells, face: number) =>
  Array.from({ length: cells.to[face] - cells.from[face] }, (_, i) => {
    const at = (cells.from[face] + i) * 4;
    const [x, y, width, height] = cells.boxes.slice(at, at + 4);
    return { x, y, width, height, cut: cells.cut[cells.from[face] + i] };
  });

const areaOf = (cells: FaceCells) =>
  cells.boxes.reduce(
    (sum, _, i) =>
      i % 4 === 2 ? sum + cells.boxes[i] * cells.boxes[i + 1] : sum,
    0,
  );

const rect = (x0: number, y0: number, x1: number, y1: number): XY[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const SIZE = { width: 320, height: 240 };
const WAYS = { tile: 32, join: 1, reach: 0.25 };

describe('the parts of 3D faces that show', () => {
  it('hides what a face in front wholly covers, tile by tile', () => {
    // A bar across, a square over its middle, both past two whole tiles.
    const faces = flat([[rect(10, 100, 310, 110)], [rect(62, 62, 200, 200)]]);
    const cells = shownCells(faces, SIZE, WAYS);
    // The square covers tiles 2 to 5 across: the bar shows left and right
    // of them, one box from its first tile to its last that shows.
    expect(boxesOf(cells, 0)).toEqual([
      { x: 7, y: 97, width: 306, height: 16, cut: 0 },
    ]);
    expect(boxesOf(cells, 1)).toHaveLength(1);
    // A bar that begins behind the square is cut to where it shows.
    const behind = flat([[rect(70, 100, 310, 110)], [rect(62, 62, 200, 200)]]);
    expect(boxesOf(shownCells(behind, SIZE, WAYS), 0)).toEqual([
      { x: 192, y: 97, width: 121, height: 16, cut: 1 },
    ]);
    // One wholly behind it is not drawn at all.
    const hidden = flat([[rect(70, 100, 180, 110)], [rect(62, 62, 200, 200)]]);
    expect(boxesOf(shownCells(hidden, SIZE, WAYS), 0)).toEqual([]);
  });

  it('hides nothing behind a hole, a hollow outline, or with a tile past the picture', () => {
    const bar = [rect(100, 100, 120, 110)];
    const holed = [rect(10, 10, 310, 230), rect(90, 90, 130, 120)];
    const hollow: XY[][] = [
      [
        [10, 10],
        [310, 10],
        [310, 230],
        [160, 20],
        [10, 230],
      ],
    ];
    for (const front of [holed, hollow]) {
      const cells = shownCells(flat([bar, front]), SIZE, WAYS);
      expect(boxesOf(cells, 0)).toHaveLength(1);
    }
    const whole = flat([bar, [rect(10, 10, 310, 230)]]);
    expect(boxesOf(shownCells(whole, SIZE, WAYS), 0)).toEqual([]);
    expect(
      boxesOf(shownCells(whole, SIZE, { ...WAYS, tile: 640 }), 0),
    ).toHaveLength(1);
  });

  it('draws a slanted face in boxes along it, joined where one costs less', () => {
    const slant = flat([
      [
        [
          [5, 5],
          [12, 5],
          [315, 235],
          [308, 235],
        ],
      ],
    ]);
    const apart = shownCells(slant, SIZE, { ...WAYS, join: 64 });
    const joined = shownCells(slant, SIZE, { ...WAYS, join: 1e9 });
    expect(boxesOf(joined, 0)).toEqual([
      { x: 2, y: 2, width: 316, height: 236, cut: 0 },
    ]);
    expect(boxesOf(apart, 0).length).toBeGreaterThan(5);
    expect(areaOf(apart)).toBeLessThan(areaOf(joined) / 3);
  });

  it('cuts a face to the picture, and says it is cut', () => {
    const faces = flat([[rect(-50, 20, 40, 60)], [rect(400, 20, 500, 60)]]);
    const cells = shownCells(faces, SIZE, WAYS);
    expect(boxesOf(cells, 0)).toEqual([
      { x: 0, y: 17, width: 43, height: 46, cut: 1 },
    ]);
    expect(boxesOf(cells, 1)).toEqual([]);
  });

  it('knows a convex outline: round once, one way, whatever points it repeats', () => {
    const convex = (loop: XY[]) =>
      isConvex(Float64Array.from(loop.flat()), 0, loop.length);
    const around = (count: number, step = 1): XY[] =>
      Array.from({ length: count }, (_, i) => {
        const turn = (i * step * 2 * Math.PI) / count;
        return [Math.cos(turn), Math.sin(turn)];
      });
    expect(convex(rect(0, 0, 2, 1))).toBe(true);
    expect(convex([...rect(0, 0, 2, 1)].reverse())).toBe(true);
    expect(convex(around(48))).toBe(true);
    expect(
      convex([
        [0, 0],
        [2, 0],
        [2, 0],
        [2, 2],
        [0, 2],
        [0, 0],
      ]),
    ).toBe(true);
    // A star in one line goes round twice; a dent; a bow tie; a line.
    expect(convex(around(5, 2))).toBe(false);
    expect(
      convex([
        [0, 0],
        [2, 0],
        [1, 1],
        [1, 1],
        [2, 2],
        [0, 2],
      ]),
    ).toBe(false);
    expect(
      convex([
        [0, 0],
        [2, 2],
        [2, 0],
        [0, 2],
      ]),
    ).toBe(false);
    expect(
      convex([
        [0, 0],
        [1, 1],
        [2, 2],
      ]),
    ).toBe(false);
  });

  // Every tile a face loses is under one convex face after it, whole; the
  // boxes hold all the rest of it, apart from each other, inside its own.
  it.each([
    ['a star revolved', { shape: 'star', points: 20, threeD: 'revolve' }],
    [
      'an ellipse beveled, twisted',
      {
        shape: 'ellipse',
        threeD: 'extrude',
        threeDTwist: 360,
        threeDBevel: 'round',
        threeDBevelBoth: true,
      },
    ],
    [
      'a star revolved past the edges',
      {
        shape: 'star',
        points: 12,
        threeD: 'revolve',
        placement: { x: -0.2, y: -0.3, width: 1.1, height: 1.2, rotation: 20 },
      },
    ],
  ])('hides only what is under one face, whole: %s', (_, given) => {
    const size = { width: 300, height: 200 };
    const faces = solid(given, size.width, size.height);
    const reach = 0.25;
    for (const tile of [4, 8, 32]) {
      const cells = shownCells(faces, size, { tile, join: tile * tile, reach });
      expect(checked(faces, cells, size, tile, reach)).toEqual({
        lost: 0,
        overlapping: 0,
        outside: 0,
      });
      if (tile === 4) expect(areaOf(cells)).toBeLessThan(boxed(faces, size));
    }
  });
});

/** The faces' own boxes' area: what they would be drawn in whole. */
function boxed(faces: FlatFaces, size: { width: number; height: number }) {
  const whole = shownCells(faces, size, { tile: 1e6, join: 1e9, reach: 0.25 });
  return areaOf(whole);
}

/** What is wrong with `cells`, each tile looked at on its own: tiles lost though they show, boxes over each other, boxes past the face's. */
function checked(
  { points, loops, faces }: FlatFaces,
  cells: FaceCells,
  { width, height }: { width: number; height: number },
  tile: number,
  reach: number,
) {
  const columns = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const count = faces.length - 1;
  const cornersOf = (face: number): XY[] => {
    const out: XY[] = [];
    for (let i = loops[faces[face]]; i < loops[faces[face + 1]]; i++) {
      out.push([points[i * 2], points[i * 2 + 1]]);
    }
    return out;
  };
  /** How far inside a convex outline a point is (below 0 outside), by its edges' lines. */
  const inside = (corners: XY[], x: number, y: number) => {
    let area = 0;
    for (let i = 0; i < corners.length; i++) {
      const [ax, ay] = corners[i];
      const [bx, by] = corners[(i + 1) % corners.length];
      area += ax * by - bx * ay;
    }
    let least = Infinity;
    for (let i = 0; i < corners.length; i++) {
      const [ax, ay] = corners[i];
      const [bx, by] = corners[(i + 1) % corners.length];
      const long = Math.hypot(bx - ax, by - ay);
      if (!long) continue;
      const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      least = Math.min(least, (cross * Math.sign(area)) / long);
    }
    return least;
  };
  // The last face that covers each tile whole, a pixel past it too.
  const over = new Int32Array(columns * rows).fill(-1);
  const convex = new Set<number>();
  for (let face = 0; face < count; face++) {
    const first = loops[faces[face]];
    const end = loops[faces[face + 1]];
    if (faces[face + 1] - faces[face] !== 1 || !isConvex(points, first, end)) {
      continue;
    }
    convex.add(face);
    const corners = cornersOf(face);
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    for (let t = 0; t < over.length; t++) {
      const x0 = (t % columns) * tile;
      const y0 = Math.floor(t / columns) * tile;
      const x1 = Math.min(width, x0 + tile);
      const y1 = Math.min(height, y0 + tile);
      if (x0 < Math.min(...xs) || x1 > Math.max(...xs)) continue;
      if (y0 < Math.min(...ys) || y1 > Math.max(...ys)) continue;
      const deep = Math.min(
        inside(corners, x0, y0),
        inside(corners, x1, y0),
        inside(corners, x0, y1),
        inside(corners, x1, y1),
      );
      if (deep >= 1) over[t] = face;
    }
  }
  let lost = 0;
  let overlapping = 0;
  let outside = 0;
  for (let face = 0; face < count; face++) {
    const corners = cornersOf(face);
    const boxes = boxesOf(cells, face);
    const xs = corners.map(([x]) => x);
    const ys = corners.map(([, y]) => y);
    const pad = 2 + reach;
    for (const [i, box] of boxes.entries()) {
      if (
        box.x < Math.max(0, Math.floor(Math.min(...xs) - pad)) ||
        box.y < Math.max(0, Math.floor(Math.min(...ys) - pad)) ||
        box.x + box.width > Math.min(width, Math.ceil(Math.max(...xs) + pad)) ||
        box.y + box.height > Math.min(height, Math.ceil(Math.max(...ys) + pad))
      ) {
        outside++;
      }
      for (const other of boxes.slice(i + 1)) {
        if (
          box.x < other.x + other.width &&
          other.x < box.x + box.width &&
          box.y < other.y + other.height &&
          other.y < box.y + box.height
        ) {
          overlapping++;
        }
      }
    }
    // Where it is drawn: along its edges, a pixel round, and (a convex
    // one) halfway to its middle.
    const middle = [xs, ys].map(
      (of) => of.reduce((a, b) => a + b, 0) / of.length,
    );
    const edges = corners.flatMap((corner, i) => {
      const edge = [corner, corners[(i + 1) % corners.length]];
      const half = edge.map(
        ([x, y]): XY => [(x + middle[0]) / 2, (y + middle[1]) / 2],
      );
      return convex.has(face) ? [edge, half] : [edge];
    });
    for (const [[ax, ay], [bx, by]] of edges) {
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay)) + 1;
      for (let s = 0; s <= steps; s++) {
        for (const [dx, dy] of [
          [0, 0],
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ]) {
          const x = Math.floor(ax + ((bx - ax) * s) / steps + dx);
          const y = Math.floor(ay + ((by - ay) * s) / steps + dy);
          if (x < 0 || y < 0 || x >= width || y >= height) continue;
          const drawn = boxes.some(
            (box) =>
              x >= box.x &&
              y >= box.y &&
              x < box.x + box.width &&
              y < box.y + box.height,
          );
          const hidden =
            over[Math.floor(y / tile) * columns + Math.floor(x / tile)] > face;
          if (!drawn && !hidden) lost++;
        }
      }
    }
  }
  return { lost, overlapping, outside };
}
