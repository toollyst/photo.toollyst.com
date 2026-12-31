import { describe, expect, it } from 'vitest';

import {
  artCorners,
  artMesh,
  findSurface,
  offSurface,
  onFace,
  onSurface,
  type Surface,
  surfaceAspect,
  surfaceNumbers,
  surfaceOf,
  type SurfaceXY as XY,
} from '../../src/surface';

const FRAME = { width: 1600, height: 1200 };
const far = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A picture's outline of something, as a mask's is read: whole pixels, a little unsteady. */
const drawn = (points: readonly XY[], unsteady = 0.6): XY[] =>
  points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length];
    const parts = Math.max(1, Math.round(far(a, b) / 3));
    return Array.from({ length: parts }, (_, k): XY => {
      const wave = Math.sin((i * 37 + k) * 12.9898) * unsteady;
      return [
        Math.round(a[0] + ((b[0] - a[0]) * k) / parts + wave),
        Math.round(a[1] + ((b[1] - a[1]) * k) / parts - wave),
      ];
    });
  });

/** A rectangle `wide` × `high` turned in space, through a lens: a flat face as a camera sees it. */
function seen(wide: number, high: number, turn: number, tilt: number): Surface {
  const lens = 1.1 * FRAME.width;
  const corners = (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([sx, sy]): XY => {
    const [x, y] = [(sx * wide) / 2, (sy * high) / 2];
    const [x1, z1] = [x * Math.cos(turn), x * Math.sin(turn)];
    const [y2, z2] = [
      y * Math.cos(tilt) - z1 * Math.sin(tilt),
      y * Math.sin(tilt) + z1 * Math.cos(tilt),
    ];
    const depth = 1500 + z2;
    return [
      FRAME.width / 2 + 60 + (x1 * lens) / depth,
      FRAME.height / 2 - 30 + (y2 * lens) / depth,
    ];
  }) as unknown as Surface['corners'];
  return { corners, frame: FRAME };
}

/** A cup's front between its sides, `lean` narrower at its foot. */
const cup = (bulge: number, lean = 0): Surface => ({
  corners: [
    [600, 300],
    [1000, 300],
    [1000 - lean, 800],
    [600 + lean, 800],
  ],
  round: [
    [800, 300 + bulge],
    [800, 800 + bulge * 1.15],
  ],
  frame: FRAME,
});
/** Its outline: the far rim over the top, its sides, its foot; a handle at the right. */
function cupOutline(surface: Surface, handle = false): XY[] {
  const to = onSurface(surface);
  const round = surface.round as readonly [XY, XY];
  const bulge = round[0][1] - surface.corners[0][1];
  const rim = Array.from({ length: 41 }, (_, i): XY => {
    const [x, y] = to(i / 40, 0);
    return [x, y - 2 * (y - 300)];
  });
  const foot = Array.from({ length: 41 }, (_, i) => to(1 - i / 40, 1));
  const [, tr, br] = surface.corners;
  const at = (t: number): XY => [
    tr[0] + (br[0] - tr[0]) * t,
    tr[1] + (br[1] - tr[1]) * t,
  ];
  const [a, b] = [at(0.2), at(0.75)];
  const grip = handle
    ? [
        a,
        ...Array.from({ length: 21 }, (_, i): XY => {
          const angle = ((i / 20 - 0.5) * Math.PI * 9) / 10;
          return [
            (a[0] + b[0]) / 2 + 20 + 130 * Math.cos(angle),
            (a[1] + b[1]) / 2 + 150 * Math.sin(angle),
          ];
        }),
        b,
      ]
    : [];
  expect(bulge).toBeGreaterThan(0);
  return drawn([...rim, ...grip, ...foot]);
}

describe('a face art is laid on', () => {
  it.each([
    ['flat', seen(500, 400, 0.6, -0.3)],
    ['round', cup(50, 30)],
  ])('%s: a place on it and back', (_, surface) => {
    const to = onSurface(surface);
    const back = offSurface(surface);
    for (const u of [0.1, 0.35, 0.5, 0.8, 0.93])
      for (const v of [-0.1, 0.2, 0.5, 0.95]) {
        const [a, b] = back(to(u, v));
        expect(a).toBeCloseTo(u, 3);
        expect(b).toBeCloseTo(v, 3);
      }
    const kept = surfaceOf(surfaceNumbers(surface), FRAME) as Surface;
    expect(far(onSurface(kept)(0.3, 0.4), to(0.3, 0.4))).toBeLessThan(0.01);
    expect(surfaceOf([1, 2, 3], FRAME)).toBeNull();
  });

  it('is as wide for how high as it is, however it is turned', () => {
    for (const [turn, tilt] of [
      [0, 0],
      [0.5, 0.2],
      [-0.8, 0.35],
      [0.3, -0.7],
    ])
      expect(
        surfaceAspect(seen(600, 400, turn, tilt)) / 1.5,
        `${turn} ${tilt}`,
      ).toBeCloseTo(1, 1);
    // Straight before the eye, half round a cup is π/2 of what is seen of it.
    expect(surfaceAspect(cup(0.001))).toBeCloseTo((Math.PI / 2) * 0.8, 2);
    // From above it looks lower than it is.
    expect(surfaceAspect(cup(80))).toBeLessThan((Math.PI / 2) * 0.8 * 0.93);
  });

  it('has art where it is put, turned and as large, told again by its corners', () => {
    const at = { u: 0.45, v: 0.55, size: 0.3, turn: 20 };
    for (const surface of [seen(500, 400, 0.5, 0.2), cup(40, 20)]) {
      const corners = artCorners(surface, at, 2);
      const again = onFace(surface, corners);
      expect(again.u).toBeCloseTo(at.u, 2);
      expect(again.v).toBeCloseTo(at.v, 2);
      expect(again.size).toBeCloseTo(at.size, 2);
      expect(again.turn).toBeCloseTo(at.turn, 0);
      const mesh = artMesh(surface, at, 2);
      expect(mesh.points).toHaveLength(128);
      expect(far([mesh.points[0], mesh.points[1]], corners[0])).toBeLessThan(
        1e-6,
      );
    }
  });
});

const worst = (a: Surface, b: Surface) =>
  Math.max(...a.corners.map((p, i) => far(p, b.corners[i])));

describe('finding the face of a thing by its outline', () => {
  it.each([
    ['a sign face on', seen(700, 300, 0, 0)],
    ['a book on a table', seen(400, 560, 0.2, 0.9)],
    ['a box’s side', seen(500, 400, -0.8, 0.1)],
    ['a wall far to the side', seen(700, 500, 1, -0.15)],
  ])('%s: its corners, within 2% of its shorter side', (_, surface) => {
    const found = findSurface(drawn(surface.corners), FRAME);
    expect(found?.surface.round).toBeUndefined();
    expect(found?.sure).toBeGreaterThan(0.8);
    const { corners } = surface;
    const short = Math.min(
      ...corners.map((p, i) => far(p, corners[(i + 1) % 4])),
    );
    expect(worst(found?.surface as Surface, surface) / short).toBeLessThan(
      0.02,
    );
  });

  it('a screen with round corners is flat, and its corners are where its sides meet', () => {
    const r = 46;
    const at = [600, 250, 1000, 950] as const;
    const corner = (x: number, y: number, from: number) =>
      Array.from({ length: 10 }, (_, i): XY => {
        const angle = from + (i / 9) * (Math.PI / 2);
        return [x + r * Math.cos(angle), y + r * Math.sin(angle)];
      });
    const outline = drawn([
      ...corner(at[0] + r, at[1] + r, Math.PI),
      ...corner(at[2] - r, at[1] + r, -Math.PI / 2),
      ...corner(at[2] - r, at[3] - r, 0),
      ...corner(at[0] + r, at[3] - r, Math.PI / 2),
    ]);
    const found = findSurface(outline, FRAME);
    expect(found?.surface.round).toBeUndefined();
    expect(
      worst(found?.surface as Surface, {
        corners: [
          [at[0], at[1]],
          [at[2], at[1]],
          [at[2], at[3]],
          [at[0], at[3]],
        ],
        frame: FRAME,
      }),
    ).toBeLessThan(8);
  });

  it.each([
    ['a can', cup(40), false],
    ['a cup from higher up', cup(90), false],
    ['a paper cup, narrower at its foot', cup(45, 60), false],
    ['a mug with its handle', cup(45), true],
    ['a mug narrowing, with its handle', cup(60, 30), true],
  ])(
    '%s: its sides and its bulge, within 3% of how wide it is',
    (_, surface, handle) => {
      const found = findSurface(cupOutline(surface, handle), FRAME);
      const round = found?.surface.round;
      expect(round).toBeDefined();
      expect(worst(found?.surface as Surface, surface) / 400).toBeLessThan(
        0.03,
      );
      for (const i of [0, 1])
        expect(
          far(round?.[i] as XY, surface.round?.[i] as XY) / 400,
        ).toBeLessThan(0.03);
    },
  );

  it('a thing without a face has a box in its middle, where it was pressed', () => {
    const blob = drawn(
      Array.from({ length: 90 }, (_, i): XY => {
        const angle = (i / 90) * 2 * Math.PI;
        const r = 260 + 70 * Math.sin(angle * 3) + 40 * Math.cos(angle * 5);
        return [800 + r * Math.cos(angle), 600 + r * Math.sin(angle)];
      }),
    );
    const found = findSurface(blob, FRAME, [860, 560]);
    expect(found?.sure).toBe(0);
    const { surface } = found as { surface: Surface };
    const [a, , c] = surface.corners;
    expect([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]).toEqual([860, 560]);
    expect(findSurface([[0, 0]], FRAME)).toBeNull();
  });
});
