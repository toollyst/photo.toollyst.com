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

  it('does nothing with none', () => {
    expect(standUp([], SIZE, NO_LENS, px)).toBeNull();
  });
});
