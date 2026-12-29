import { describe, expect, it } from 'vitest';

import {
  type Camera,
  camerasOf,
  type Rotation,
  rotationOf,
  type Shared,
  turned,
} from '../../src/stack/cameras';
import type { Match } from '../../src/stack/features';
import { multiplyH, ransac } from '../../src/stack/homography';

const SIZE = { width: 800, height: 600 };
const FOCAL = 700;

/** Deterministic noise about 0, up to 1. */
const noise = (() => {
  let seed = 11;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return (seed / 2147483648) * 2 - 1;
  };
})();

const transpose = (m: Rotation): Rotation => [
  m[0],
  m[3],
  m[6],
  m[1],
  m[4],
  m[7],
  m[2],
  m[5],
  m[8],
];

/** A camera turned `yaw` to the right, tilted down `pitch` and rolled `roll`, in degrees. */
const looking = (yaw: number, pitch = 0, roll = 0): Rotation => {
  const rad = Math.PI / 180;
  return multiplyH(
    rotationOf([0, 0, -roll * rad]),
    multiplyH(rotationOf([pitch * rad, 0, 0]), rotationOf([0, -yaw * rad, 0])),
  );
};

/** What two cameras share: a grid of `i`'s points where `j` sees them, `off` px wrong at most, their lens looking at `aside` pixels from the middle. */
function sharedBy(
  rs: Rotation[],
  off: number,
  f = FOCAL,
  aside = [0, 0],
): Shared[] {
  const cx = SIZE.width / 2 + aside[0];
  const cy = SIZE.height / 2 + aside[1];
  const out: Shared[] = [];
  for (let i = 0; i < rs.length; i++) {
    for (let j = i + 1; j < rs.length; j++) {
      const turn = multiplyH(rs[j], transpose(rs[i]));
      const matches: Match[] = [];
      for (let y = 20; y < SIZE.height; y += 40) {
        for (let x = 20; x < SIZE.width; x += 40) {
          const [a, b, c] = turned(turn, [x - cx, y - cy, f]);
          if (c <= 0) continue;
          const bx = (a / c) * f + cx;
          const by = (b / c) * f + cy;
          if (bx < 0 || by < 0 || bx > SIZE.width || by > SIZE.height) continue;
          matches.push({
            ax: x,
            ay: y,
            bx: bx + noise() * off,
            by: by + noise() * off,
          });
        }
      }
      const fit = ransac(matches, 'homography', { least: 12, seed: i * 7 + j });
      if (fit) out.push({ i, j, ...fit });
    }
  }
  return out;
}

const angle = (a: Rotation, b: Rotation) => {
  const m = multiplyH(a, transpose(b));
  const trace = Math.min(3, Math.max(-1, m[0] + m[4] + m[8]));
  return (Math.acos((trace - 1) / 2) * 180) / Math.PI;
};

/** How each camera stands to the first, which no choice of the scene's axes changes. */
const toFirst = (all: { r: Rotation }[]) =>
  all.map(({ r }) => multiplyH(r, transpose(all[0].r)));

describe('the cameras of a panorama', () => {
  it('finds a whole circle of tilted shots: nothing adds up round it', () => {
    const rs = Array.from({ length: 12 }, (_, k) =>
      looking(k * 30, 4 * Math.sin(k), 2 * Math.cos(k * 2)),
    );
    const { cameras, error } = camerasOf(
      12,
      sharedBy(rs, 0.5),
      rs.map(() => SIZE),
      FOCAL * 1.15,
    );
    const found = cameras as Camera[];
    expect(found.every(Boolean)).toBe(true);
    expect(error).toBeLessThan(0.6);
    for (const { focal } of found) {
      expect(Math.abs(focal / FOCAL - 1)).toBeLessThan(0.005);
    }
    const want = toFirst(rs.map((r) => ({ r })));
    toFirst(found).forEach((r, k) => {
      expect(angle(r, want[k])).toBeLessThan(0.1);
    });
  });

  it('finds where a lens looks when it is not the middle, as in cropped shots', () => {
    const rs = Array.from({ length: 12 }, (_, k) =>
      looking(k * 30, 4 * Math.sin(k), 2 * Math.cos(k * 2)),
    );
    const { cameras, error } = camerasOf(
      12,
      sharedBy(rs, 0.2, FOCAL, [9, -14]),
      rs.map(() => SIZE),
      FOCAL,
    );
    const [{ aside, focal }] = cameras as Camera[];
    expect(error).toBeLessThan(0.3);
    expect(Math.abs(focal / FOCAL - 1)).toBeLessThan(0.005);
    expect(Math.abs(aside[0] * focal - 9)).toBeLessThan(1);
    expect(Math.abs(aside[1] * focal + 14)).toBeLessThan(1);
  });

  it('stands a sweep level that began tilted, its middle ahead', () => {
    // Five shots round an upright axis, the first camera leaning 3°.
    const rs = [-40, -20, 0, 20, 40].map((yaw) => looking(yaw, 6, 0));
    const lean = rotationOf([0, 0, (3 * Math.PI) / 180]);
    const { cameras } = camerasOf(
      5,
      sharedBy(
        rs.map((r) => multiplyH(r, lean)),
        0.3,
      ),
      rs.map(() => SIZE),
      FOCAL,
    );
    // The horizon's directions stay on one height in the scene.
    (cameras as Camera[]).forEach(({ r }, k) => {
      expect(angle(r, rs[k])).toBeLessThan(0.2);
    });
  });

  it('leaves out a shot that shares nothing; shots slid along a wall line up as from afar', () => {
    const rs = [0, 25, 50].map((yaw) => looking(yaw));
    const shared = sharedBy(rs, 0.2);
    const { cameras } = camerasOf(
      4,
      shared,
      [...rs, 0].map(() => SIZE),
      FOCAL,
    );
    expect(cameras[3]).toBeNull();
    expect(cameras.slice(0, 3).every(Boolean)).toBe(true);
    // Shots slid sideways over a wall: as a long lens turning hardly at all.
    const slid = [0, 1, 2].flatMap((i) =>
      [1, 2].flatMap((step) => {
        const j = i + step;
        if (j > 2) return [];
        const matches = Array.from({ length: 200 }, (_, k) => {
          const ax = 300 * step + ((k * 37) % (500 - 300 * (step - 1)));
          const ay = (k * 53) % 600;
          return { ax, ay, bx: ax - 300 * step, by: ay };
        });
        const h = [1, 0, -300 * step, 0, 1, 0, 0, 0, 1];
        return [{ i, j, h, inliers: matches }];
      }),
    );
    const moved = camerasOf(
      3,
      slid,
      rs.map(() => SIZE),
      FOCAL,
    );
    expect(moved.error).toBeLessThan(1);
    expect((moved.cameras[0] as Camera).focal).toBeGreaterThan(SIZE.width * 4);
  });
});
