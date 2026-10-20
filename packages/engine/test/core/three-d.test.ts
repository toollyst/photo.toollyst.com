import { describe, expect, it } from 'vitest';

import {
  litColor,
  outlineLoops,
  type ThreeDSettings,
  threeDFaces,
} from '../../src/core/three-d';
import type { PathData } from '../../src/core/vector-path';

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
});
