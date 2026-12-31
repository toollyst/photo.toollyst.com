import { describe, expect, it } from 'vitest';
import type { PathData } from '../../src/core/path/vector-path';
import {
  litColor,
  outlineLoops,
  type ThreeDSettings,
  threeDFaces,
  threeDScene,
} from '../../src/core/three-d';

/** A square 100 across around 0, 0. */
const SQUARE: PathData = [
  {
    closed: true,
    points: [
      { x: -50, y: -50 },
      { x: 50, y: -50 },
      { x: 50, y: 50 },
      { x: -50, y: 50 },
    ],
  },
];

const FLAT: ThreeDSettings = {
  kind: 'extrude',
  depth: 40,
  cap: true,
  rotateX: 0,
  rotateY: 0,
  rotateZ: 0,
  perspective: 0,
  revolve: 360,
  offset: 0,
  lightAngle: 0,
  lightHeight: 90,
  intensity: 1,
  ambient: 0.2,
  highlight: 0,
};

const SIZE = { width: 100, height: 100 };

/** The points a face spans across x and y. */
const spanOf = (face: { loops: { x: number; y: number }[][] }) => {
  const xs = face.loops.flat().map((p) => p.x);
  const ys = face.loops.flat().map((p) => p.y);
  return {
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys),
  };
};

describe('3D', () => {
  it('extrudes a square seen head on: its front on top, lit full by a light from the front', () => {
    const faces = threeDFaces(SQUARE, SIZE, FLAT);
    // Front, back and four sides.
    expect(faces).toHaveLength(6);
    const front = faces[faces.length - 1];
    expect(spanOf(front)).toEqual({ width: 100, height: 100 });
    expect(front.light).toBeCloseTo(1);
    // The sides face away from the light: only the ambient light.
    const sides = faces.filter((face) => {
      const { width, height } = spanOf(face);
      return width < 1e-6 || height < 1e-6;
    });
    expect(sides).toHaveLength(4);
    for (const side of sides) expect(side.light).toBeCloseTo(0.2);
  });

  it('turned, shows its sides; in perspective, the near face is the bigger', () => {
    const turned = threeDFaces(SQUARE, SIZE, { ...FLAT, rotateY: 40 });
    const widths = turned.map((face) => spanOf(face).width);
    expect(widths.filter((width) => width > 5).length).toBeGreaterThan(2);

    const deep = threeDFaces(SQUARE, SIZE, {
      ...FLAT,
      depth: 100,
      perspective: 60,
    });
    const [back] = deep;
    const front = deep[deep.length - 1];
    expect(spanOf(front).width).toBeGreaterThan(spanOf(back).width * 1.2);
  });

  it('draws the cap facing the eye over every side, however wide the shape', () => {
    // Two small squares far apart, like letters of a word: the near one's
    // sides come nearer than the middle of the front, yet the front hides them.
    const word: PathData = [-450, 400].map((left) => ({
      closed: true,
      points: [
        { x: left, y: -25 },
        { x: left + 50, y: -25 },
        { x: left + 50, y: 25 },
        { x: left, y: 25 },
      ],
    }));
    for (const perspective of [0, 40]) {
      const faces = threeDFaces(
        word,
        { width: 900, height: 50 },
        {
          ...FLAT,
          depth: 60,
          rotateX: -22,
          rotateY: -24,
          perspective,
        },
      );
      const front = faces[faces.length - 1];
      // The front is the cap with both squares, and nothing comes after it.
      expect(front.loops).toHaveLength(2);
      expect(faces[0].loops).toHaveLength(2);
    }
  });

  it('revolves an open line around the left edge into a ring of faces', () => {
    const line: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: -50 },
          { x: 50, y: 50 },
        ],
      },
    ];
    const faces = threeDFaces(line, SIZE, {
      ...FLAT,
      kind: 'revolve',
      rotateX: -20,
    });
    expect(faces).toHaveLength(48);
    // A cone 200 across at its base, around the left edge (x = −50).
    const xs = faces.flatMap((face) => face.loops.flat().map((p) => p.x));
    expect(Math.min(...xs)).toBeCloseTo(-150, 0);
    expect(Math.max(...xs)).toBeCloseTo(50, 0);
  });

  it('inflates a square cell by cell: its edge stays, its middle puffs depth high and faces the light', () => {
    const inflate = { ...FLAT, kind: 'inflate' as const };
    const faces = threeDFaces(SQUARE, SIZE, inflate);
    // 24 × 24 cells and a flat back.
    expect(faces).toHaveLength(24 * 24 + 1);
    const xs = faces.flatMap((face) => face.loops.flat().map((p) => p.x));
    expect(Math.min(...xs)).toBeCloseTo(-50);
    expect(Math.max(...xs)).toBeCloseTo(50);
    // The cell at the middle faces the light; one at the edge leans away.
    const at = (x: number, y: number) =>
      faces.find((face) => {
        const points = face.loops.flat();
        const { width } = spanOf(face);
        return (
          points.length === 4 &&
          width < 10 &&
          Math.min(...points.map((p) => p.x)) <= x &&
          Math.max(...points.map((p) => p.x)) >= x &&
          Math.min(...points.map((p) => p.y)) <= y &&
          Math.max(...points.map((p) => p.y)) >= y
        );
      });
    expect(at(1, 1)?.light).toBeGreaterThan(0.9);
    expect(at(-48, 1)?.light).toBeLessThan(at(1, 1)?.light ?? 0);

    // Seen from the side: from its flat back to its top, depth deep.
    const side = (settings: Partial<ThreeDSettings>) =>
      threeDFaces(SQUARE, SIZE, {
        ...inflate,
        rotateY: 90,
        ...settings,
      }).flatMap((face) => face.loops.flat().map((p) => p.x));
    const one = side({});
    expect(Math.max(...one) - Math.min(...one)).toBeCloseTo(40, 0);
    // Both sides: twice as deep, and no flat back.
    const both = side({ bothSides: true });
    expect(Math.max(...both) - Math.min(...both)).toBeCloseTo(80, 0);
    expect(
      threeDFaces(SQUARE, SIZE, { ...inflate, bothSides: true }),
    ).toHaveLength(2 * 24 * 24);
    // Round puffs higher near its edge than a cone.
    const mean = (values: number[]) =>
      values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(mean(side({ volume: 1 }))).toBeGreaterThan(
      mean(side({ volume: 0 })) + 2,
    );
  });

  it('inflates around a hole, leaving it open', () => {
    const ring: PathData = [
      ...SQUARE,
      {
        closed: true,
        points: [
          { x: -20, y: -20 },
          { x: 20, y: -20 },
          { x: 20, y: 20 },
          { x: -20, y: 20 },
        ],
      },
    ];
    const faces = threeDFaces(ring, SIZE, {
      ...FLAT,
      kind: 'inflate',
      bothSides: true,
    });
    // No face lies within the hole.
    const within = faces.filter((face) =>
      face.loops
        .flat()
        .every((p) => Math.abs(p.x) < 19.9 && Math.abs(p.y) < 19.9),
    );
    expect(within).toHaveLength(0);
    expect(faces.length).toBeGreaterThan(400);
  });

  it('follows curves in a few straight steps, closed ones without their first point again', () => {
    const [loop] = outlineLoops([
      {
        closed: true,
        points: [
          { x: 0, y: 0, out: { x: 40, y: 0 } },
          { x: 40, y: 40, in: { x: 40, y: 0 } },
        ],
      },
    ]);
    expect(loop.points.length).toBeGreaterThan(4);
    expect(loop.points.at(-1)).not.toEqual(loop.points[0]);
  });

  it('lights toward the shade color, a highlight toward white', () => {
    expect(
      litColor([200, 100, 0], [0, 0, 50], { light: 0.5, shine: 0 }),
    ).toEqual([100, 50, 25]);
    expect(litColor([200, 100, 0], [0, 0, 0], { light: 1, shine: 1 })).toEqual([
      255, 255, 255,
    ]);
  });

  it('revolves an outline of 3,000 points: every one of its 144,000 faces', () => {
    // As many as this were spread into one call's arguments, and none drawn.
    const many: PathData = [
      {
        closed: true,
        points: Array.from({ length: 3000 }, (_, i) => {
          const turn = (i / 3000) * 2 * Math.PI;
          return { x: 50 * Math.cos(turn), y: 50 * Math.sin(turn) };
        }),
      },
    ];
    const faces = threeDFaces(many, SIZE, { ...FLAT, kind: 'revolve' });
    expect(faces).toHaveLength(144_000);
  });
});

describe('3D extrude, twisted and tapered', () => {
  it('turns and narrows its back, the sides in rings between', () => {
    const faces = threeDFaces(SQUARE, SIZE, {
      ...FLAT,
      twist: 45,
      taper: 0.5,
    });
    // Front, back and four sides in each of 5 rings (one each 10°).
    expect(faces).toHaveLength(2 + 4 * 5);
    // Seen head on, the back (drawn first) is half as wide, turned 45°:
    // its corners on the axes, 50·√2 / 2 out.
    const [back] = faces;
    const xs = back.loops.flat().map((p) => p.x);
    expect(Math.max(...xs)).toBeCloseTo(25 * Math.SQRT2);
    const front = faces[faces.length - 1];
    expect(spanOf(front)).toEqual({ width: 100, height: 100 });
  });
});

describe('3D extrude, beveled', () => {
  it('cuts its front edge in: a smaller front, a ring of bevel faces round it', () => {
    const faces = threeDFaces(SQUARE, SIZE, {
      ...FLAT,
      bevel: { shape: 'classic', width: 10, height: 10 },
    });
    // Front, back, the bevel's four faces and the sides' four.
    expect(faces).toHaveLength(2 + 4 + 4);
    const front = faces[faces.length - 1];
    expect(spanOf(front)).toEqual({ width: 80, height: 80 });
    // The back keeps its size unless both sides are beveled.
    expect(spanOf(faces[0])).toEqual({ width: 100, height: 100 });
    const both = threeDFaces(SQUARE, SIZE, {
      ...FLAT,
      bevel: { shape: 'round', width: 10, height: 10, bothSides: true },
    });
    expect(spanOf(both[0])).toEqual({ width: 80, height: 80 });
    // A round bevel: six faces each side, round each of its four edges.
    expect(both).toHaveLength(2 + 4 * 6 * 2 + 4);
  });

  it('cuts a hole’s edge outward, into the fill', () => {
    const ring: PathData = [
      ...SQUARE,
      {
        closed: true,
        points: [
          { x: -20, y: -20 },
          { x: 20, y: -20 },
          { x: 20, y: 20 },
          { x: -20, y: 20 },
        ],
      },
    ];
    const faces = threeDFaces(ring, SIZE, {
      ...FLAT,
      bevel: { shape: 'classic', width: 5, height: 5 },
    });
    const front = faces[faces.length - 1];
    const [outer, hole] = front.loops;
    expect(spanOf({ loops: [outer] }).width).toBeCloseTo(90);
    expect(spanOf({ loops: [hole] }).width).toBeCloseTo(50);
  });
});

describe('3D bevel on a thin shape', () => {
  it('narrows to what the shape holds instead of folding over itself', () => {
    // A bar 10 across, beveled 10 in: as asked, its front would turn inside out.
    const bar: PathData = [
      {
        closed: true,
        points: [
          { x: -50, y: -5 },
          { x: 50, y: -5 },
          { x: 50, y: 5 },
          { x: -50, y: 5 },
        ],
      },
    ];
    const faces = threeDFaces(bar, SIZE, {
      ...FLAT,
      bevel: { shape: 'classic', width: 10, height: 10 },
    });
    const front = faces[faces.length - 1];
    for (const point of front.loops.flat()) {
      expect(Math.abs(point.x)).toBeLessThan(50);
      expect(Math.abs(point.y)).toBeLessThan(5);
    }
    // Still beveled: the front is inside the bar, not on it.
    const span = spanOf(front);
    expect(span.height).toBeGreaterThan(0);
    expect(span.height).toBeLessThan(10);
  });
});

describe('3D front, for mapped artwork', () => {
  it('maps a point of a turned extrusion’s front where its face is drawn', () => {
    const { faces, front } = threeDScene(SQUARE, SIZE, {
      ...FLAT,
      rotateY: 30,
    });
    if (!front) throw new Error('no front');
    const drawn = faces[faces.length - 1];
    // Its corners land where the front face's are.
    for (const [i, corner] of SQUARE[0].points.entries()) {
      const at = front.map(corner.x, corner.y);
      expect(at.x).toBeCloseTo(drawn.loops[0][i].x);
      expect(at.y).toBeCloseTo(drawn.loops[0][i].y);
    }
    expect(front.drawn).toEqual(drawn.loops);
  });

  it('has none when its front faces away', () => {
    expect(threeDScene(SQUARE, SIZE, { ...FLAT, rotateY: 150 }).front).toBe(
      null,
    );
  });

  it('wraps a revolve’s side, as a label round a bottle: where it faces the eye, pinched at its edges', () => {
    // A square round its left edge (x −50): a cylinder 100 round, 100 tall.
    const { front } = threeDScene(SQUARE, SIZE, { ...FLAT, kind: 'revolve' });
    if (!front) throw new Error('no side');
    // Unrolled: round it at its widest, by along the profile (top, side, bottom).
    const [box] = front.flat;
    expect(box[2].x).toBeCloseTo(2 * Math.PI * 100);
    expect(box[2].y).toBeCloseTo(300);
    // Artwork goes where it faces the eye: the side's middle, nearest.
    const center = front.center ?? { x: 0, y: 0 };
    expect(center.x).toBeCloseTo((Math.PI / 2) * 100, 0);
    expect(center.y).toBeCloseTo(150);
    const middle = front.map(center.x, center.y);
    expect(middle.x).toBeCloseTo(-50, 0);
    expect(middle.y).toBeCloseTo(0);
    // A quarter round, the edge seen.
    expect(front.map(center.x + (Math.PI / 2) * 100, 150).x).toBeCloseTo(
      -150,
      0,
    );
    // Further round is behind: pinched onto that edge, never past it.
    const behind = front.map(center.x + Math.PI * 100, 150);
    expect(behind.x).toBeGreaterThanOrEqual(-150.01);
    expect(behind.x).toBeLessThan(-149);
    // What faces the eye spans the cylinder across.
    const xs = front.drawn.flat().map((p) => p.x);
    expect(Math.min(...xs)).toBeCloseTo(-150, 0);
    expect(Math.max(...xs)).toBeCloseTo(50, 0);
  });

  it('lifts a point on an inflated front as high as it puffs', () => {
    const { front } = threeDScene(SQUARE, SIZE, {
      ...FLAT,
      kind: 'inflate',
      rotateY: 90,
    });
    if (!front) throw new Error('no front');
    // Seen from the side, x is how high: the middle highest, the edge low.
    expect(front.map(0, 0).x).toBeCloseTo(20);
    expect(front.map(-50, 0).x).toBeCloseTo(-20);
  });
});
