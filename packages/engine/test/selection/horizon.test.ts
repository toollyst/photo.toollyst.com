import { describe, expect, it } from 'vitest';
import { type DepthMap, depthOn, scaledDepth } from '../../src/selection/depth';
import { horizonOf } from '../../src/selection/horizon';

/*
 * The horizon by how far things are (docs/build/items/A-10.md), in scenes
 * drawn as a camera sees them: nearness on the ground is how far under the
 * horizon it is, over how high the camera is held.
 */

const [WIDE, HIGH] = [196, 130];

/** Numbers as if by chance, −1 to 1, the same for the same place. */
const chance = (x: number, y: number) => {
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 31 - 1;
};

type Scene = {
  /** Where its horizon is, 0–1 down. */
  horizon: number;
  /** How much it leans: down for each of the picture's width across. */
  lean?: number;
  /** Things that stand on the ground: where their feet are, how wide and how tall (0–1 of the picture's height). */
  things?: { x: number; foot: number; wide: number; tall: number }[];
  /** A far wall's nearness: a room, with no sky. */
  wall?: number;
  /** How rough the ground is, and how unsure the model. */
  rough?: number;
  /** Hills on the horizon, 0–1 of the height. */
  hills?: number;
};

const drawn = ({
  horizon,
  lean = 0,
  things = [],
  wall = 0,
  rough = 0,
  hills = 0,
}: Scene): DepthMap => {
  const under = (x: number, y: number) => y - horizon - lean * (x - 0.5);
  const near = Float32Array.from({ length: WIDE * HIGH }, (_, i) => {
    const x = ((i % WIDE) + 0.5) / WIDE;
    const y = (Math.floor(i / WIDE) + 0.5) / HIGH;
    const waves = Math.sin(x * 23) * Math.sin(y * 31);
    const ground = under(x, y) * (1 + rough * waves);
    const hill = under(x, y) > -hills * Math.abs(Math.sin(x * 7)) ? 0.012 : 0;
    const thing = things
      .filter(
        ({ x: at, foot, wide, tall }) =>
          Math.abs(x - at) < wide / 2 && y < foot && y > foot - tall,
      )
      .map(({ x: at, foot }) => under(at, foot));
    const most = Math.max(ground, wall, hill, ...thing);
    return most > 0
      ? most * (1 + rough * 0.3 * chance(i % WIDE, Math.floor(i / WIDE)))
      : 0;
  });
  // As the model gives it: in no scale to speak of.
  return { width: WIDE, height: HIGH, ...scaledDepth(near.map((n) => n * 17)) };
};

const person = (x: number, foot: number, horizon: number) => ({
  x,
  foot,
  wide: 0.05,
  tall: (foot - horizon) * 1.06,
});

const SCENES: Record<string, Scene> = {
  'an open field': { horizon: 0.5 },
  'seen from above': { horizon: 0.15 },
  'with little of the ground in it': { horizon: 0.78 },
  'with the horizon over the picture': { horizon: -0.2 },
  'with people on it': {
    horizon: 0.42,
    things: [
      person(0.2, 0.95, 0.42),
      person(0.35, 0.7, 0.42),
      person(0.8, 0.6, 0.42),
    ],
  },
  'with a house over a third of it': {
    horizon: 0.55,
    things: [{ x: 0.75, foot: 0.72, wide: 0.45, tall: 0.6 }],
  },
  'rough, read roughly': { horizon: 0.48, rough: 0.12 },
  'under hills': { horizon: 0.5, hills: 0.12 },
  'a room, its wall near': { horizon: 0.4, wall: 0.16 },
  'held a little askew': { horizon: 0.45, lean: 0.06 },
};

describe('the horizon, by how far things are', () => {
  it.each(Object.entries(SCENES))('%s', (_, scene) => {
    const found = horizonOf(drawn(scene));
    expect(found).not.toBeNull();
    expect(Math.abs((found ?? 9) - scene.horizon)).toBeLessThan(0.03);
  });

  it('is told in a room only where endless is known: its wall is not', () => {
    const { endless, ...room } = drawn({ horizon: 0.4, wall: 0.16 });
    expect(endless).toBeGreaterThan(120);
    expect(horizonOf(room)).toBeGreaterThan(0.5);
  });

  it('goes where the photo is put', () => {
    const map = drawn({ horizon: 0.5 });
    // Its lower 80%, as a crop leaves it.
    const cut = depthOn(map, [1, 0, 0, 0, 0.8, 0.2, 0, 0, 1], {
      width: WIDE,
      height: HIGH,
    });
    expect(cut.endless).toBe(map.endless);
    expect(horizonOf(cut)).toBeCloseTo((0.5 - 0.2) / 0.8, 1);
  });

  it('is not made up where no ground is seen: a wall, a sky, nothing', () => {
    const flat = (near: (x: number, y: number) => number): DepthMap => ({
      width: WIDE,
      height: HIGH,
      ...scaledDepth(
        Float32Array.from({ length: WIDE * HIGH }, (_, i) =>
          near((i % WIDE) / WIDE, Math.floor(i / WIDE) / HIGH),
        ),
      ),
    });
    expect(horizonOf(flat(() => 3))).toBeNull();
    expect(horizonOf(flat((x) => 3 + x))).toBeNull();
    expect(horizonOf(flat((_, y) => 3 + 0.2 * y))).toBeNull();
    // Far below, as a bird sees it, all of it is as far.
    expect(horizonOf(flat((x, y) => 5 + chance(x * 99, y * 99)))).toBeNull();
  });
});
