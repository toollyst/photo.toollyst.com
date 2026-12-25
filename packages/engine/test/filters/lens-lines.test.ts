import { describe, expect, it } from 'vitest';

import type { LensProfile } from '../../src/core/lens-profile';
import { type LensSettings, NO_LENS } from '../../src/filters/lens';
import { lensPlaces, standUp, standWalls } from '../../src/filters/lens-lines';

const SIZE = { width: 1200, height: 800 };
const px = ({ x, y }: { x: number; y: number }) => ({
  x: x * SIZE.width,
  y: y * SIZE.height,
});

const PROFILE: LensProfile = {
  name: 'Barrel',
  distortion: [0, -0.06, 0, 0.01],
  red: [1, 0, 0],
  blue: [1, 0, 0],
  vignetting: [0, 0, 0],
};

const SETTINGS: LensSettings = {
  ...NO_LENS,
  profile: PROFILE,
  distortion: 15,
  vertical: -30,
  horizontal: 20,
  rotate: 4,
  aspect: 25,
  constrain: true,
};

describe('places through a lens correction', () => {
  it('come back to where they were, however it bends, leans and turns', () => {
    const { from, to } = lensPlaces(SIZE, SETTINGS);
    for (const x of [0.1, 0.4, 0.5, 0.9]) {
      for (const y of [0.05, 0.5, 0.8]) {
        const back = to(from({ x, y }));
        expect(Math.hypot(back.x - x, back.y - y)).toBeLessThan(1e-6);
      }
    }
  });
});

/** Two walls that lean in, as a camera held up sees them, bent by its lens. */
function walls(settings: LensSettings) {
  const { from } = lensPlaces(SIZE, settings);
  return [0.2, 0.8].map((x) => ({
    a: from({ x, y: 0.1 }),
    b: from({ x, y: 0.9 }),
  }));
}

const leanOf = (
  line: { a: { x: number; y: number }; b: { x: number; y: number } },
  settings: LensSettings,
  seen: (at: { x: number; y: number }) => { x: number; y: number },
) => {
  const { to } = lensPlaces(SIZE, settings);
  const [a, b] = [seen(to(line.a)), seen(to(line.b))];
  return Math.abs((Math.atan2(b.x - a.x, Math.abs(b.y - a.y)) * 180) / Math.PI);
};

describe('standing lines up', () => {
  const bent = { ...NO_LENS, profile: PROFILE, distortion: 15 };

  it('makes two walls upright through the profile, by hand or not', () => {
    const lines = walls({ ...bent, vertical: -25, rotate: 3 });
    const made = standUp(lines, SIZE, bent, px);
    expect(made?.rotate).toBeCloseTo(3, 1);
    expect(made?.vertical).toBeCloseTo(-25, 0);
    for (const line of lines) {
      expect(leanOf(line, { ...bent, ...made }, px)).toBeLessThan(0.05);
    }
  });

  it('counts the turn the photo is straightened by after it', () => {
    const angle = (5 * Math.PI) / 180;
    const seen = (at: { x: number; y: number }) => {
      const { x, y } = px(at);
      return {
        x: x * Math.cos(angle) - y * Math.sin(angle),
        y: x * Math.sin(angle) + y * Math.cos(angle),
      };
    };
    const lines = walls({ ...bent, vertical: -25, rotate: 3 });
    const made = standUp(lines, SIZE, bent, seen, 'vertical');
    // What is left to turn: 3° of its own, less the 5° that come after.
    expect(made?.rotate).toBeCloseTo(-2, 0);
    for (const line of lines) {
      expect(leanOf(line, { ...bent, ...made }, seen)).toBeLessThan(0.05);
    }
  });

  it('knows an upright line of a photo on its side by how it is seen', () => {
    const seen = (at: { x: number; y: number }) => {
      const { x, y } = px(at);
      return { x: -y, y: x };
    };
    const { from } = lensPlaces(SIZE, { ...NO_LENS, horizontal: 20 });
    const lines = [0.2, 0.8].map((y) => ({
      a: from({ x: 0.1, y }),
      b: from({ x: 0.9, y }),
    }));
    const made = standUp(lines, SIZE, NO_LENS, seen);
    expect(made?.horizontal).toBeCloseTo(20, 0);
    for (const line of lines) {
      expect(leanOf(line, { ...NO_LENS, ...made }, seen)).toBeLessThan(0.05);
    }
  });

  it('goes by the walls among lines that lean their own way', () => {
    const { from } = lensPlaces(SIZE, { ...NO_LENS, vertical: 30, rotate: -2 });
    const wall = (x: number, lean = 0) => {
      const [a, b] = [from({ x, y: 0.2 }), from({ x: x + lean, y: 0.8 })];
      return [a.x, a.y, b.x, b.y] as const;
    };
    const lines = [0.1, 0.25, 0.6, 0.9].map((x) => wall(x));
    const made = standWalls([...lines, wall(0.4, 0.08)], SIZE, NO_LENS, px);
    expect(made?.vertical).toBeCloseTo(30, 0);
    expect(made?.rotate).toBeCloseTo(-2, 0);
    // One wall says nothing of how the others lean.
    expect(standWalls([wall(0.1)], SIZE, NO_LENS, px)).toBeNull();
  });

  /** A line up the picture at `x`, that leans so many degrees; `tall` of its height. */
  const leaning = (x: number, degrees: number, tall = 0.8) => {
    const half =
      (Math.tan((degrees * Math.PI) / 180) * tall * SIZE.height) /
      SIZE.width /
      2;
    return [x - half, 0.5 - tall / 2, x + half, 0.5 + tall / 2] as const;
  };

  it('stands up nothing where it would lean the walls of one side more', () => {
    // Old houses on a street, none plumb: many lines on the right that lean
    // together, a wall on the left that stands nearly upright.
    const right = [0.76, 0.8, 0.84, 0.88, 0.89].map((x) => leaning(x, -3.7));
    const street = [leaning(0.03, 0.3), leaning(0.32, 1.5), ...right];
    expect(standWalls(street, SIZE, NO_LENS, px)).toBeNull();
    // On its side, the same.
    const onSide = street.map(
      ([x1, y1, x2, y2]) => [y1, 1 - x1, y2, 1 - x2] as const,
    );
    const seen = ({ x, y }: { x: number; y: number }) => ({
      x: (1 - y) * SIZE.width,
      y: x * SIZE.height,
    });
    const size = { width: SIZE.height, height: SIZE.width };
    expect(standWalls(onSide, size, NO_LENS, seen, 'horizontal')).toBeNull();
  });

  it('needs walls well apart, on one side of the photo or not', () => {
    const lean = (x: number) => leaning(x, -20 * (x - 0.5));
    const close = [0.77, 0.81, 0.87, 0.88].map(lean);
    expect(standWalls(close, SIZE, NO_LENS, px)).toBeNull();
    // Those in the middle tell how it is turned, those on a side how it leans.
    const made = standWalls([...close, lean(0.45)], SIZE, NO_LENS, px);
    expect(made?.vertical).toBeGreaterThan(20);
    expect(Math.abs(made?.rotate ?? 9)).toBeLessThan(0.5);
  });

  it('is not kept from it by a beam that slants, however it ends up', () => {
    const lines = [0.1, 0.25, 0.7, 0.9].map((x) => leaning(x, 2 - 8 * x));
    const made = standWalls(lines, SIZE, NO_LENS, px);
    expect(made).not.toBeNull();
    const beam = leaning(0.3, 15, 0.5);
    expect(standWalls([...lines, beam], SIZE, NO_LENS, px)).toEqual(made);
  });

  it('leaves walls that stand as they are', () => {
    const lines = [0.1, 0.3, 0.7, 0.9].map((x, k) =>
      leaning(x, [0.02, -0.03, 0.02, 0][k]),
    );
    const made = standWalls(lines, SIZE, NO_LENS, px);
    expect(Math.abs(made?.rotate ?? 9)).toBeLessThan(0.05);
    expect(Math.abs(made?.vertical ?? 9)).toBeLessThan(0.5);
  });

  it('does nothing with none', () => {
    expect(standUp([], SIZE, NO_LENS, px)).toBeNull();
  });
});
