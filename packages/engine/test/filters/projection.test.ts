import { describe, expect, it } from 'vitest';

import {
  type LensSettings,
  lensCorrect,
  NO_LENS,
} from '../../src/filters/lens';
import { lensPlaces } from '../../src/filters/lens-lines';
import {
  type ProjectionKeeps,
  projectionBack,
  projectionFor,
  projectionPlan,
  projectionTo,
  stretchAt,
} from '../../src/filters/projection';

const HALF_MM = Math.hypot(18, 12);

/**
 * Ten group photos as a wide lens takes them: heads (balls 24 cm across) in
 * rows before a wall of boards, metres from the camera. Where each head is
 * drawn is worked out, so how stretched it is, is known.
 */
type Scene = {
  name: string;
  focal: number;
  /** Width over height. */
  shape: number;
  /** Across, up from the axis, and how far, in metres. */
  heads: [number, number, number][];
};

const row = (count: number, width: number, up: number, far: number) =>
  Array.from({ length: count }, (_, i): [number, number, number] => [
    (i / (count - 1) - 0.5) * width,
    up,
    far,
  ]);

const SCENES: Scene[] = [
  {
    name: 'a team, 24 mm',
    focal: 24,
    shape: 3 / 2,
    heads: row(7, 3.9, 0.3, 3),
  },
  {
    name: 'two rows, 24 mm',
    focal: 24,
    shape: 3 / 2,
    heads: [...row(6, 3.6, 0.7, 3.2), ...row(5, 3, 0, 2.7)],
  },
  {
    name: 'a wedding, 20 mm',
    focal: 20,
    shape: 3 / 2,
    heads: row(11, 6.2, 0.5, 4),
  },
  {
    name: 'at a table, 20 mm',
    focal: 20,
    shape: 3 / 2,
    heads: [
      [-1.5, 0.2, 2],
      [-0.8, 0.3, 2.5],
      [0, 0.3, 2.8],
      [0.8, 0.3, 2.5],
      [1.5, 0.2, 2],
    ],
  },
  {
    name: 'in a room, 16 mm',
    focal: 16,
    shape: 3 / 2,
    heads: row(8, 5.2, 0.3, 2.7),
  },
  {
    name: 'three rows, 16 mm',
    focal: 16,
    shape: 3 / 2,
    heads: [
      ...row(7, 5.6, 1, 3.4),
      ...row(7, 5, 0.4, 2.9),
      ...row(5, 3.6, -0.3, 2.4),
    ],
  },
  {
    name: 'a phone’s 13 mm',
    focal: 13,
    shape: 4 / 3,
    heads: row(6, 3.4, 0.2, 1.7),
  },
  {
    name: 'a phone’s 24 mm',
    focal: 24,
    shape: 4 / 3,
    heads: row(5, 2.5, 0.4, 2.2),
  },
  {
    name: 'stood on its side, 18 mm',
    focal: 18,
    shape: 2 / 3,
    heads: [...row(3, 1.6, 1.1, 2.3), ...row(4, 1.7, 0.2, 2.3)],
  },
  {
    name: 'a selfie, 20 mm',
    focal: 20,
    shape: 4 / 3,
    heads: [
      [-0.45, -0.1, 0.7],
      [0, 0.1, 0.9],
      [0.45, 0.15, 0.8],
      [0.8, 0.3, 1.2],
    ],
  },
];

const HEAD = 0.12;

const halfOf = (shape: number) => {
  const long = Math.hypot(shape, 1);
  return { x: shape / long, y: 1 / long };
};

/** Half diagonals from the middle of what is at a place of the scene. */
const drawnAt = (focal: number, [x, y, z]: readonly number[]) =>
  [((x / z) * focal) / HALF_MM, ((-y / z) * focal) / HALF_MM] as [
    number,
    number,
  ];

/** The outline of a ball as the lens draws it. */
function outline(focal: number, head: readonly number[]): [number, number][] {
  const far = Math.hypot(...head);
  const to = head.map((n) => n / far);
  const aside = Math.hypot(to[0], to[2]);
  const a = [to[2] / aside, 0, -to[0] / aside];
  const b = [(-to[0] * to[1]) / aside, aside, (-to[1] * to[2]) / aside];
  const wide = Math.tan(Math.asin(HEAD / far));
  return Array.from({ length: 180 }, (_, i) => {
    const t = (i / 180) * 2 * Math.PI;
    return drawnAt(
      focal,
      to.map((n, k) => n + wide * (Math.cos(t) * a[k] + Math.sin(t) * b[k])),
    );
  });
}

/** Its longest way over its shortest, across its middle. */
function longness(points: readonly (readonly [number, number])[]) {
  const widths = Array.from({ length: 90 }, (_, i) => {
    const t = (i / 90) * Math.PI;
    const along = points.map(([x, y]) => x * Math.cos(t) + y * Math.sin(t));
    return Math.max(...along) - Math.min(...along);
  });
  return Math.max(...widths) / Math.min(...widths);
}

/** How far a line drawn through places is from straight. */
function bent(points: readonly (readonly [number, number])[]) {
  const [a, b] = [points[0], points[points.length - 1]];
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return Math.max(
    ...points.map(
      ([x, y]) =>
        Math.abs((x - a[0]) * (b[1] - a[1]) - (y - a[1]) * (b[0] - a[0])) /
        long,
    ),
  );
}

const KEEPS: ProjectionKeeps[] = ['lines', 'faces'];

/** The most stretched head of a scene, before and after what is found for it. */
function facesOf({ focal, shape, heads }: Scene, keeps: ProjectionKeeps) {
  const half = halfOf(shape);
  const places = heads.map((head) => drawnAt(focal, head));
  for (const [x, y] of places) {
    expect(Math.abs(x)).toBeLessThan(half.x);
    expect(Math.abs(y)).toBeLessThan(half.y);
  }
  const amount = projectionFor(places, focal, keeps, half) ?? 0;
  const plan = projectionPlan(amount, keeps, half);
  const outlines = heads.map((head) => outline(focal, head));
  const worst = (drawn: [number, number][][]) =>
    Math.max(...drawn.map(longness)) - 1;
  return {
    amount,
    plan,
    half,
    before: worst(outlines),
    after: worst(
      outlines.map((points) =>
        points.map(([x, y]) => projectionTo(plan, x, y)),
      ),
    ),
  };
}

describe('what a wide lens stretches near the edges', () => {
  it('is less than half as much on ten group photos, with every wall and floor straight', () => {
    const left = SCENES.map((scene) => {
      const { plan, half, before, after } = facesOf(scene, 'lines');
      expect(before, scene.name).toBeGreaterThan(0.1);
      const line = (from: [number, number], to: [number, number]) =>
        bent(
          Array.from({ length: 41 }, (_, i) =>
            projectionTo(
              plan,
              from[0] + ((to[0] - from[0]) * i) / 40,
              from[1] + ((to[1] - from[1]) * i) / 40,
            ),
          ),
        ) /
        (2 * half.y);
      for (const at of [-0.95, -0.6, -0.2, 0.3, 0.8]) {
        expect(
          line([-half.x, at * half.y], [half.x, at * half.y]),
        ).toBeLessThan(1e-9);
        expect(
          line([at * half.x, -half.y], [at * half.x, half.y]),
        ).toBeLessThan(1e-9);
        // What recedes: a floor’s boards, the edges where walls meet it.
        for (const y of [-half.y, half.y]) {
          expect(
            line([at * half.x, y], [0, 0.1 * half.y]),
            scene.name,
          ).toBeLessThan(0.015);
        }
        // Whatever slants across a corner, the worst there is.
        expect(
          line([-half.x, at * half.y], [half.x, -half.y]),
          scene.name,
        ).toBeLessThan(0.055);
      }
      return { before, after };
    });
    // As a whole: heads in the corners (the one stood on its side) can't be
    // helped so, which `faces` is for.
    const all = (of: 'before' | 'after') =>
      left.reduce((sum, each) => sum + each[of], 0) / left.length;
    expect(all('after')).toBeLessThan(all('before') / 2);
  });

  it('is gone when faces are kept, the lines bent no more than a little', () => {
    for (const scene of SCENES) {
      const { before, after } = facesOf(scene, 'faces');
      expect(after, scene.name).toBeLessThan(0.03);
      expect(after).toBeLessThan(before / 4);
    }
  });

  it('leaves no edge empty, and touches the picture’s own edge', () => {
    for (const keeps of KEEPS) {
      for (const shape of [3 / 2, 2 / 3, 1, 16 / 9]) {
        const half = halfOf(shape);
        for (const amount of [1, 40, 100]) {
          const plan = projectionPlan(amount, keeps, half);
          let nearest = 1;
          for (let i = 0; i <= 20; i++) {
            const t = i / 10 - 1;
            for (const [u, v] of [
              [t * half.x, half.y],
              [half.x, t * half.y],
            ]) {
              const [x, y] = projectionBack(plan, u, v);
              const over = Math.max(Math.abs(x) / half.x, Math.abs(y) / half.y);
              expect(over).toBeLessThan(1 + 1e-9);
              nearest = Math.min(nearest, 1 - over);
            }
          }
          expect(nearest).toBeLessThan(1e-9);
        }
      }
    }
  });

  it('goes there and back', () => {
    for (const keeps of KEEPS) {
      const plan = projectionPlan(70, keeps, halfOf(3 / 2));
      const [x, y] = projectionBack(plan, ...projectionTo(plan, -0.61, 0.33));
      expect(x).toBeCloseTo(-0.61, 9);
      expect(y).toBeCloseTo(0.33, 9);
    }
  });

  it('says how stretched a face is, as it is drawn', () => {
    const half = halfOf(3 / 2);
    const plan = projectionPlan(30, 'lines', half);
    const head = [1.6, 0.5, 2.2];
    const drawn = outline(20, head).map(([x, y]) => projectionTo(plan, x, y));
    expect(stretchAt(plan, HALF_MM / 20, ...drawnAt(20, head))).toBeCloseTo(
      longness(drawn),
      2,
    );
  });

  it('has nothing to do where no face is stretched', () => {
    const half = halfOf(3 / 2);
    expect(projectionFor([[0.05, -0.1]], 24, 'lines', half)).toBeNull();
    expect(projectionFor([[0.6, -0.1]], 70, 'lines', half)).toBeNull();
    expect(projectionFor([], 16, 'lines', half)).toBeNull();
  });
});

describe('a lens correction with it', () => {
  const size = { width: 300, height: 200 };
  const wide: Partial<LensSettings> = { projection: 60 };

  it('finds each place again, stood up and turned as well', () => {
    for (const keeps of KEEPS) {
      const { from, to } = lensPlaces(size, {
        ...NO_LENS,
        ...wide,
        projectionKeeps: keeps,
        vertical: -20,
        rotate: 3,
        aspect: 12,
        distortion: 8,
        constrain: true,
      });
      const back = from(to({ x: 0.31, y: 0.77 }));
      expect(back.x).toBeCloseTo(0.31, 6);
      expect(back.y).toBeCloseTo(0.77, 6);
    }
  });

  it('keeps upright what was stood up', () => {
    const settings = { ...NO_LENS, vertical: -30 };
    const plain = lensPlaces(size, settings);
    const { to } = lensPlaces(size, { ...settings, ...wide });
    // A wall that stands in the one stands in the other.
    const wall = [0.2, 0.5, 0.8].map((y) => to(plain.from({ x: 0.85, y })));
    expect(wall[1].x).toBeCloseTo(wall[0].x, 9);
    expect(wall[2].x).toBeCloseTo(wall[0].x, 9);
  });

  it('draws what it says, and fills the picture', () => {
    const { width, height } = size;
    const data = new Float32Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++)
        data.set([x, y, 0, 1], (y * width + x) * 4);
    }
    const settings = { ...NO_LENS, ...wide };
    const out = lensCorrect({ width, height, data }, settings);
    for (let i = 3; i < out.data.length; i += 4) expect(out.data[i]).toBe(1);
    const at = (150 * width + 260) * 4;
    const { from } = lensPlaces(size, settings);
    const place = from({ x: 260.5 / width, y: 150.5 / height });
    expect(out.data[at]).toBeCloseTo(place.x * width - 0.5, 0);
    expect(out.data[at + 1]).toBeCloseTo(place.y * height - 0.5, 0);
  });
});
