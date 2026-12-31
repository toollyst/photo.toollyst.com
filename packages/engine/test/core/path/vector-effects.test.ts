import { describe, expect, it } from 'vitest';
import {
  activeEffects,
  applyVectorEffects,
  normalizeEffects,
  scaleEffects,
  type VectorEffect,
} from '../../../src/core/path/vector-effects';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';
import {
  envelopeMap,
  envelopePath,
  meshMap,
} from '../../../src/core/place/envelope';
import { identityWarp } from '../../../src/core/place/placement';
import { flatten } from '../flatten';

/** A square `side` units big, its top left at x, y, drawn clockwise on screen. */
const square = (side: number, x = 0, y = 0): PathData => [
  {
    closed: true,
    points: [
      { x, y },
      { x: x + side, y },
      { x: x + side, y: y + side },
      { x, y: y + side },
    ],
  },
];

/** Signed area of a polygon (the shoelace). */
function signedArea(points: readonly PathXY[]): number {
  let sum = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  });
  return sum / 2;
}

/** The area a path covers, its subpaths summed by sign. */
const areaOf = (path: PathData) =>
  Math.abs(flatten(path).reduce((sum, ring) => sum + signedArea(ring), 0));

function boundsOf(path: PathData) {
  const all = flatten(path).flat();
  const xs = all.map((point) => point.x);
  const ys = all.map((point) => point.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/** One effect, every value filled in. */
const effect = (raw: Record<string, unknown>) =>
  normalizeEffects([raw])[0] as VectorEffect;

/** The one piece an effect makes of `path`. */
function only(path: PathData, raw: Record<string, unknown>, rule?: 'evenodd') {
  const pieces = applyVectorEffects(path, [effect(raw)], rule);
  expect(pieces).toHaveLength(1);
  return pieces[0];
}

describe('effects as stored', () => {
  it('fills in what is left out, keeps values in range, drops what is not one', () => {
    expect(
      normalizeEffects([
        { type: 'offset' },
        { type: 'twist', angle: 99999 },
        { type: 'nothing' },
        { type: 'zigzag', ridges: 2.6, points: 'odd', hidden: true },
        null,
      ]),
    ).toEqual([
      { type: 'offset', amount: 1, join: 'miter', miterLimit: 4 },
      { type: 'twist', angle: 3600 },
      { type: 'zigzag', size: 1, ridges: 3, points: 'smooth', hidden: true },
    ]);
  });

  it('draws only those shown that change something', () => {
    expect(
      activeEffects([
        { type: 'offset', amount: 0 },
        { type: 'round', radius: 2, hidden: true },
        { type: 'transform' },
        { type: 'pucker', amount: -20 },
      ]),
    ).toEqual([{ type: 'pucker', amount: -20 }]);
    expect(activeEffects(undefined)).toEqual([]);
  });

  it('keeps its pixels when the canvas changes: lengths scaled, density the other way', () => {
    expect(
      scaleEffects(
        [
          { type: 'offset', amount: 2 },
          { type: 'roughen', size: 1, detail: 20 },
          { type: 'twist', angle: 90 },
        ],
        0.5,
      ),
    ).toEqual([
      { type: 'offset', amount: 1, join: 'miter', miterLimit: 4 },
      { type: 'roughen', size: 0.5, detail: 40, points: 'smooth', seed: 0 },
      { type: 'twist', angle: 90 },
    ]);
  });
});

describe('Offset Path', () => {
  it('grows a square with sharp, round or beveled corners', () => {
    const sharp = only(square(10), { type: 'offset', amount: 1 });
    expect(areaOf(sharp)).toBeCloseTo(144, 3);
    expect(boundsOf(sharp)).toEqual({
      left: -1,
      top: -1,
      right: 11,
      bottom: 11,
    });
    const round = only(square(10), {
      type: 'offset',
      amount: 1,
      join: 'round',
    });
    expect(areaOf(round)).toBeCloseTo(140 + Math.PI, 1);
    const bevel = only(square(10), {
      type: 'offset',
      amount: 1,
      join: 'bevel',
    });
    expect(areaOf(bevel)).toBeCloseTo(142, 3);
  });

  it('cuts a sharp corner off past the limit', () => {
    const cut = only(square(10), {
      type: 'offset',
      amount: 1,
      miterLimit: 1.2,
    });
    // √2 offsets out is past 1.2: beveled.
    expect(areaOf(cut)).toBeCloseTo(142, 3);
  });

  it('shrinks the same way whichever way it winds, and is gone when shrunk away', () => {
    const shrunk = only(square(10), { type: 'offset', amount: -1 });
    expect(areaOf(shrunk)).toBeCloseTo(64, 3);
    const reversed: PathData = [
      { closed: true, points: [...square(10)[0].points].reverse() },
    ];
    expect(areaOf(only(reversed, { type: 'offset', amount: -1 }))).toBeCloseTo(
      64,
      3,
    );
    expect(
      applyVectorEffects(square(10), [effect({ type: 'offset', amount: -6 })]),
    ).toEqual([]);
  });

  it('leaves no loops behind at an inside corner', () => {
    // An L: its inside corner makes a swallowtail when grown.
    const l: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 4, y: 0 },
          { x: 4, y: 6 },
          { x: 10, y: 6 },
          { x: 10, y: 10 },
          { x: 0, y: 10 },
        ],
      },
    ];
    const grown = only(l, { type: 'offset', amount: 1 });
    expect(grown).toHaveLength(1);
    // 64, a band 1 wide along its 40 of edge, 5 sharp corners, less
    // where the band overlaps itself at the inside one.
    expect(areaOf(grown)).toBeCloseTo(64 + 40 + 5 - 1, 3);
  });

  it('grows two overlapping squares into one outline', () => {
    const grown = only([...square(10), ...square(10, 5, 5)], {
      type: 'offset',
      amount: 1,
    });
    expect(grown).toHaveLength(1);
    expect(boundsOf(grown)).toEqual({
      left: -1,
      top: -1,
      right: 16,
      bottom: 16,
    });
  });

  it('shrinks a hole as the shape around it grows', () => {
    const ring = [...square(10), ...square(4, 3, 3)];
    const grown = only(ring, { type: 'offset', amount: 1 }, 'evenodd');
    expect(grown).toHaveLength(2);
    expect(areaOf([grown[0]]) - areaOf([grown[1]])).toBeCloseTo(144 - 4, 3);
  });

  it('puts a band round an open line, round at the ends', () => {
    const line: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
      },
    ];
    const band = only(line, { type: 'offset', amount: 1, join: 'round' });
    expect(areaOf(band)).toBeCloseTo(20 + Math.PI, 1);
  });
});

describe('Roughen and Zig Zag', () => {
  it('roughens the same way each time, another way with another seed', () => {
    const rough = { type: 'roughen', size: 1, detail: 10 };
    const once = only(square(10), rough);
    expect(only(square(10), rough)).toEqual(once);
    expect(only(square(10), { ...rough, seed: 1 })).not.toEqual(once);
    // 10 points along every 10 units: 4 anchors and 40 more.
    expect(once[0].points).toHaveLength(44);
    for (const point of once[0].points) {
      expect(point.in).toBeDefined();
    }
  });

  it('zig zags every other point out, the rest in', () => {
    const zig = only(square(10), {
      type: 'zigzag',
      size: 1,
      ridges: 1,
      points: 'corner',
    });
    const points = zig[0].points;
    // Each anchor and one ridge between: 8 points, straight lines.
    expect(points).toHaveLength(8);
    expect(points.every((point) => !point.in && !point.out)).toBe(true);
    // The middle of the top edge, moved a unit off it.
    expect(Math.abs(points[1].y)).toBeCloseTo(1, 6);
    expect(points[1].x).toBeCloseTo(5, 6);
    expect(Math.sign(points[1].y)).not.toBe(Math.sign(points[3].x - 10));
  });
});

describe('Pucker & Bloat, Twist, Round Corners', () => {
  it('pulls the segments in or pushes them out, the corners kept', () => {
    const puckered = only(square(10), { type: 'pucker', amount: -50 });
    const bloated = only(square(10), { type: 'pucker', amount: 50 });
    expect(puckered[0].points.map(({ x, y }) => ({ x, y }))).toEqual(
      square(10)[0].points,
    );
    expect(areaOf(puckered)).toBeLessThan(100);
    expect(areaOf(bloated)).toBeGreaterThan(100);
  });

  it('twists the middle, not the far edge', () => {
    const twisted = only(square(10), { type: 'twist', angle: 90 });
    // The corners are as far as it reaches: they stay.
    const corners = twisted[0].points.filter(
      ({ x, y }) =>
        [0, 10].includes(Math.round(x)) && [0, 10].includes(Math.round(y)),
    );
    expect(corners.length).toBeGreaterThanOrEqual(4);
    expect(areaOf(twisted)).toBeCloseTo(100, 0);
    expect(twisted[0].points.length).toBeGreaterThan(4);
  });

  it('rounds each corner with arcs of the radius', () => {
    const rounded = only(square(10), { type: 'round', radius: 2 });
    expect(rounded[0].points).toHaveLength(8);
    expect(areaOf(rounded)).toBeCloseTo(100 - (4 - Math.PI) * 4, 1);
    // No more than half a side: a big radius makes a circle-ish square.
    const most = only(square(10), { type: 'round', radius: 25 });
    expect(areaOf(most)).toBeCloseTo(Math.PI * 25, 0);
  });

  it('cuts corners round the other way or straight, only those picked', () => {
    // Inverted: a quarter disc of the radius taken out at each corner.
    const inverted = only(square(10), {
      type: 'round',
      radius: 2,
      corner: 'inverted',
    });
    expect(areaOf(inverted)).toBeCloseTo(100 - Math.PI * 4, 1);
    // Chamfer: a right triangle 2 by 2 cut off each.
    const chamfer = only(square(10), {
      type: 'round',
      radius: 2,
      corner: 'chamfer',
    });
    expect(chamfer[0].points).toHaveLength(8);
    expect(areaOf(chamfer)).toBeCloseTo(100 - 2 * 4, 1);
    // Only the first corner drawn (the top left) and the third.
    const two = only(square(10), {
      type: 'round',
      radius: 2,
      corner: 'chamfer',
      at: [3, 1, 3, 0, 1.5],
    });
    expect(effect({ type: 'round', at: [3, 1, 3, 0, 1.5] })).toMatchObject({
      at: [1, 3],
    });
    expect(areaOf(two)).toBeCloseTo(100 - 2 * 2, 1);
    const points = two[0].points;
    expect(points.some((p) => p.x === 0 && p.y === 0)).toBe(false);
    expect(points.some((p) => p.x === 10 && p.y === 0)).toBe(true);
  });

  it('leaves smooth points and an open line’s ends', () => {
    const line: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
          { x: 10, y: 10 },
        ],
      },
    ];
    const rounded = only(line, { type: 'round', radius: 1 });
    expect(rounded[0].points).toHaveLength(4);
    expect(rounded[0].points[0]).toEqual({ x: 0, y: 0 });
    expect(rounded[0].points[3]).toEqual({ x: 10, y: 10 });
  });
});

describe('Transform', () => {
  it('moves, scales and turns about the middle', () => {
    const moved = only(square(10), {
      type: 'transform',
      scaleX: 50,
      moveX: 20,
    });
    expect(boundsOf(moved)).toEqual({
      left: 22.5,
      top: 0,
      right: 27.5,
      bottom: 10,
    });
  });

  it('keeps the outline and makes copies, each moved once more', () => {
    const pieces = applyVectorEffects(square(10), [
      effect({ type: 'transform', moveX: 20, copies: 2 }),
    ]);
    expect(pieces.map((piece) => boundsOf(piece).left)).toEqual([0, 20, 40]);
  });

  it('winds a mirrored copy as the outline winds', () => {
    const [flipped] = applyVectorEffects(square(10), [
      effect({ type: 'transform', flipX: true }),
    ]);
    expect(Math.sign(signedArea(flatten(flipped)[0]))).toBe(
      Math.sign(signedArea(square(10)[0].points)),
    );
  });

  it('runs the effects in order, after the copies too', () => {
    const pieces = applyVectorEffects(square(10), [
      effect({ type: 'transform', moveX: 20, copies: 1 }),
      effect({ type: 'offset', amount: 1 }),
    ]);
    expect(pieces).toHaveLength(2);
    expect(pieces.map(areaOf).map(Math.round)).toEqual([144, 144]);
  });
});

describe('an envelope', () => {
  it('bends nothing without a bend, nor with a flat mesh', () => {
    expect(envelopeMap({ style: 'arc', bend: 0 }, 1)).toBeNull();
    expect(envelopeMap({ mesh: identityWarp(3, 3) }, 1)).toBeNull();
  });

  it('bends the outline by a style, its lines made curves', () => {
    const map = envelopeMap({ style: 'arch', bend: 50 }, 2);
    if (!map) throw new Error('no map');
    const box = { width: 20, height: 10 };
    const bent = envelopePath(square(10, -10, -5), map, box);
    // Lifted at the middle of the top, not at its corners.
    const top = bent[0].points.filter(({ y }) => y < -5.1);
    expect(top.length).toBeGreaterThan(0);
    expect(bent[0].points.some((point) => point.out)).toBe(true);
  });

  it('bends by a mesh, and on straight past its edges', () => {
    const mesh = identityWarp(2, 2);
    // The bottom right corner pulled out.
    mesh.points[6] = 1.5;
    mesh.points[7] = 1.5;
    const map = meshMap(mesh);
    expect(map(1, 1)).toEqual([1.5, 1.5]);
    expect(map(0, 0)[0]).toBeCloseTo(0, 6);
    // Past the right edge it goes on as the mesh runs there.
    const [x] = map(1.5, 0);
    expect(x).toBeCloseTo(1.5, 3);
  });
});

/** Whether `at` is filled by `path`, nonzero. */
function filledAt(path: PathData, at: PathXY): boolean {
  let winding = 0;
  for (const ring of flatten(path)) {
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length];
      if (a.y <= at.y === b.y <= at.y) return;
      const x = a.x + ((at.y - a.y) / (b.y - a.y)) * (b.x - a.x);
      if (x > at.x) winding += b.y > a.y ? 1 : -1;
    });
  }
  return winding !== 0;
}

describe('Tweak and Free Distort', () => {
  it('Tweak moves each point at random, within its share of the size', () => {
    const tweaked = only(square(20), {
      type: 'tweak',
      horizontal: 10,
      vertical: 5,
      inHandles: false,
      outHandles: false,
    });
    const before = square(20)[0].points;
    tweaked[0].points.forEach((point, i) => {
      expect(Math.abs(point.x - before[i].x)).toBeLessThanOrEqual(2);
      expect(Math.abs(point.y - before[i].y)).toBeLessThanOrEqual(1);
      expect(point.in).toBeUndefined();
    });
    expect(tweaked).not.toEqual(square(20));
    // The same seed, the same moves; another, others.
    expect(only(square(20), { type: 'tweak', seed: 3 })).toEqual(
      only(square(20), { type: 'tweak', seed: 3 }),
    );
    expect(only(square(20), { type: 'tweak', seed: 4 })).not.toEqual(
      only(square(20), { type: 'tweak', seed: 3 }),
    );
    // The handles only: the corners stay, the straight sides curve.
    const curved = only(square(20), { type: 'tweak', anchors: false });
    curved[0].points.forEach((point, i) => {
      expect(point.x).toBe(before[i].x);
      expect(point.y).toBe(before[i].y);
      expect(point.in).toBeDefined();
      expect(point.out).toBeDefined();
    });
    expect(
      activeEffects([{ type: 'tweak', horizontal: 0, vertical: 0 }]),
    ).toEqual([]);
  });

  it('Free Distort takes the box’s corners where they are moved', () => {
    const [ring] = only(square(10), {
      type: 'free-distort',
      topRightX: 50,
      bottomLeftY: -20,
    });
    expect(ring.points).toEqual([
      { x: 0, y: 0 },
      { x: 15, y: 0 },
      { x: 10, y: 10 },
      { x: 0, y: 8 },
    ]);
    expect(activeEffects([{ type: 'free-distort' }])).toEqual([]);
  });
});

describe('Scribble', () => {
  const plain = {
    type: 'scribble',
    angle: 0,
    width: 0.4,
    spacing: 2,
    spacingVariation: 0,
    overlap: 0,
    overlapVariation: 0,
    curviness: 0,
    curvinessVariation: 0,
  };

  it('fills a square with one line back and forth across it', () => {
    const [scribbled] = applyVectorEffects(square(20), [effect(plain)]);
    // Rows at 1, 3 … 19 down: on them filled, between them not.
    for (const y of [1, 3, 11, 19]) {
      expect(filledAt(scribbled, { x: 10, y }), `row ${y}`).toBe(true);
      expect(filledAt(scribbled, { x: 10, y: y + 0.15 })).toBe(true);
    }
    for (const y of [2, 10, 18]) {
      expect(filledAt(scribbled, { x: 10, y }), `gap ${y}`).toBe(false);
    }
    // Its turns join the rows at the sides, one end then the other.
    expect(filledAt(scribbled, { x: 20, y: 2 })).toBe(true);
    expect(filledAt(scribbled, { x: 0, y: 2 })).toBe(false);
    expect(filledAt(scribbled, { x: 0, y: 4 })).toBe(true);
    // About the line's length times its width: ten rows and nine turns.
    expect(areaOf(scribbled)).toBeGreaterThan((10 * 20 + 9 * 2) * 0.4 * 0.9);
    expect(areaOf(scribbled)).toBeLessThan((10 * 20 + 9 * 2) * 0.4 * 1.1);
    const box = boundsOf(scribbled);
    expect(box.left).toBeCloseTo(-0.2, 1);
    expect(box.right).toBeCloseTo(20.2, 1);
  });

  it('goes the way of its angle, past the edge by its overlap, round at its turns', () => {
    const [upright] = applyVectorEffects(square(20), [
      effect({ ...plain, angle: 90 }),
    ]);
    // Upright rows at x = 1, 3 …: down the middle filled, across a gap not.
    expect(filledAt(upright, { x: 1, y: 10 })).toBe(true);
    expect(filledAt(upright, { x: 2, y: 10 })).toBe(false);
    const [over] = applyVectorEffects(square(20), [
      effect({ ...plain, overlap: 2 }),
    ]);
    expect(boundsOf(over).left).toBeCloseTo(-2.2, 1);
    // Round turns bulge out past the rows' ends.
    const [round] = applyVectorEffects(square(20), [
      effect({ ...plain, curviness: 50 }),
    ]);
    expect(boundsOf(round).right).toBeGreaterThan(20.6);
  });

  it('scribbles each part of a U on its own, not across its gap', () => {
    const u: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 6, y: 0 },
          { x: 6, y: 14 },
          { x: 14, y: 14 },
          { x: 14, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 20 },
          { x: 0, y: 20 },
        ],
      },
    ];
    const [scribbled] = applyVectorEffects(u, [effect(plain)]);
    expect(filledAt(scribbled, { x: 3, y: 5 })).toBe(true);
    expect(filledAt(scribbled, { x: 17, y: 5 })).toBe(true);
    expect(filledAt(scribbled, { x: 10, y: 5 })).toBe(false);
    expect(filledAt(scribbled, { x: 10, y: 17 })).toBe(true);
  });

  it('keeps its pixels when the picture is resized', () => {
    const [scaled] = scaleEffects([effect(plain)], 2);
    expect(scaled).toMatchObject({ width: 0.8, spacing: 4, angle: 0 });
  });
});

describe('Convert to Shape', () => {
  const star: PathData = [
    {
      closed: true,
      points: [
        { x: 10, y: 0 },
        { x: 13, y: 7 },
        { x: 20, y: 8 },
        { x: 14, y: 13 },
        { x: 16, y: 20 },
        { x: 10, y: 16 },
        { x: 4, y: 20 },
        { x: 6, y: 13 },
        { x: 0, y: 8 },
        { x: 7, y: 7 },
      ],
    },
  ];

  it('draws a rectangle round the outline, wider and taller by the extra', () => {
    const [box] = applyVectorEffects(star, [
      effect({ type: 'shape', shape: 'rect', extraWidth: 4, extraHeight: 2 }),
    ]);
    expect(box).toHaveLength(1);
    expect(box[0].points).toHaveLength(4);
    expect(boundsOf(box)).toMatchObject({
      left: -2,
      top: -1,
      right: 22,
      bottom: 21,
    });
    expect(areaOf(box)).toBeCloseTo(24 * 22, 6);
  });

  it('rounds the rectangle’s corners, or draws an ellipse in its bounds', () => {
    const [rounded] = applyVectorEffects(star, [
      effect({
        type: 'shape',
        shape: 'rounded',
        extraWidth: 0,
        extraHeight: 0,
        radius: 4,
      }),
    ]);
    // A 20 square less four corners' slivers (4² less a quarter circle).
    expect(areaOf(rounded)).toBeCloseTo(400 - 4 * (16 - Math.PI * 4), 0);
    expect(boundsOf(rounded)).toMatchObject({ left: 0, top: 0 });
    const [ellipse] = applyVectorEffects(star, [
      effect({
        type: 'shape',
        shape: 'ellipse',
        extraWidth: 0,
        extraHeight: 0,
      }),
    ]);
    expect(areaOf(ellipse)).toBeCloseTo(Math.PI * 100, 0);
    expect(boundsOf(ellipse).right).toBeCloseTo(20, 6);
  });

  it('shrinks with a negative extra, and draws nothing past nothing', () => {
    const [smaller] = applyVectorEffects(square(20), [
      effect({
        type: 'shape',
        shape: 'rect',
        extraWidth: -10,
        extraHeight: -10,
      }),
    ]);
    expect(boundsOf(smaller)).toMatchObject({ left: 5, right: 15 });
    const gone = applyVectorEffects(square(20), [
      effect({ type: 'shape', shape: 'rect', extraWidth: -30, extraHeight: 0 }),
    ]);
    expect(gone).toEqual([]);
  });

  it('is a shape by default, and keeps its pixels when the picture is resized', () => {
    expect(effect({ type: 'shape' })).toMatchObject({
      shape: 'rect',
      extraWidth: 2,
      extraHeight: 2,
      radius: 1,
    });
    const [scaled] = scaleEffects([effect({ type: 'shape' })], 2);
    expect(scaled).toMatchObject({
      extraWidth: 4,
      extraHeight: 4,
      radius: 2,
    });
  });
});
