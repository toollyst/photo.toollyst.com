import { describe, expect, it } from 'vitest';

import { affinePoint } from '../../../src/core/place/affine';
import {
  boxOfEyes,
  EYE_SIDES,
  type EyeSide,
  eyePixels,
  eyesAt,
  eyesFit,
  eyesOpen,
  type FaceIn,
  layEyes,
  type PartOf,
  sourceOfEyes,
} from '../../../src/layers/face/open-eyes';
import { faceParts, type Point } from '../../../src/layers/face/points';
import { seenFace } from './real-face';

const EYES = [36, 52] as const;

/** A face with one or both of its eyes shut: the lids together, a little under the middle. */
function shut(points: readonly number[], which = [0, 1]): number[] {
  const now = [...points];
  for (const eye of which) {
    const at = (i: number) => (EYES[eye] + i) * 2;
    const [ax, ay] = [points[at(0)], points[at(0) + 1]];
    const [bx, by] = [points[at(8)], points[at(8) + 1]];
    for (let i = 0; i < 16; i++) {
      const [x, y] = [points[at(i)], points[at(i) + 1]];
      const t =
        ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) /
        ((bx - ax) ** 2 + (by - ay) ** 2);
      const [lx, ly] = [ax + t * (bx - ax), ay + t * (by - ay)];
      const sag = 4 * t * (1 - t) * 0.004;
      now[at(i)] = lx + (x - lx) * 0.08;
      now[at(i) + 1] = ly + sag + (y - ly) * 0.08;
    }
  }
  return now;
}
const square = (points: readonly number[], size = 1000): FaceIn => ({
  points,
  of: { width: size, height: size },
});
const lids = ({ points, of }: FaceIn, side: EyeSide): Point[] => {
  const parts = faceParts(points, of.width, of.height);
  if (!parts) throw new Error('no face');
  const [a, b] = parts.eyes;
  const first = a[0].x < b[0].x ? a : b;
  return side === 'left' ? first : first === a ? b : a;
};
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe('the eyes of a face', () => {
  it('are told open or shut each on its own side', () => {
    const open = eyesOpen(seenFace(), { width: 1000, height: 1000 });
    expect(open?.left).toBeGreaterThan(0.2);
    expect(open?.right).toBeGreaterThan(0.2);
    const wink = eyesOpen(shut(seenFace(), [0]), { width: 1000, height: 1000 });
    expect(wink?.left).toBeLessThan(0.1);
    expect(wink?.right).toBeGreaterThan(0.2);
    expect(eyesOpen([1, 2], { width: 10, height: 10 })).toBeNull();
  });

  it('fit the better the less the head is turned, and say what is amiss', () => {
    const to = square(shut(seenFace()));
    const fit = (seen: Parameters<typeof seenFace>[0], closed = false) => {
      const points = seenFace(seen);
      const said = eyesFit(square(closed ? shut(points) : points), to);
      if (!said) throw new Error('no face');
      return said;
    };
    expect(fit({}).amiss).toEqual([]);
    expect(fit({ aside: 6 }).off).toBeLessThan(fit({ aside: 14 }).off);
    expect(fit({ aside: 40 }).amiss).toContain('turned');
    expect(fit({}, true).amiss).toEqual(['closed']);
    expect(fit({}, true).off).toBeGreaterThan(fit({ aside: 14 }).off);
    expect(fit({ size: 0.1 }).amiss).toEqual(['small']);
    // How a head leans is no matter: the eyes lean with it.
    expect(Math.abs(fit({ tilt: 25 }).off - fit({}).off)).toBeLessThan(0.02);
  });
});

describe('eyes laid on another face', () => {
  it('have their corners where its own are, however the two were taken', () => {
    for (const here of [{}, { tilt: 20, size: 0.24 }, { aside: 12, nod: 6 }])
      for (const there of [
        {},
        { aside: 8, tilt: -10, size: 0.4 },
        { aside: here.aside ?? 0, nod: -5, size: 0.15 },
      ]) {
        const from = square(seenFace(there), 1600);
        const to = square(shut(seenFace(here)));
        for (const { side, map, width } of layEyes(from, to) ?? []) {
          const [theirs, own] = [lids(from, side), lids(to, side)];
          for (const corner of [0, 8])
            expect(
              far(affinePoint(map, theirs[corner]), own[corner]) / width,
              JSON.stringify([here, there, side, corner]),
            ).toBeLessThan(0.04);
        }
      }
  });

  it('take the place of both lids as they were and as they will be, under the brow', () => {
    const to = square(shut(seenFace({ tilt: 15 })));
    const laid = layEyes(square(seenFace()), to) ?? [];
    expect(laid.map(({ side }) => side)).toEqual([...EYE_SIDES]);
    const parts = faceParts(to.points, 1000, 1000);
    for (const { side, map, place } of laid) {
      const inside = ({ x, y }: Point) => {
        let is = false;
        place.forEach((p, i) => {
          const q = place[(i + place.length - 1) % place.length];
          if (
            p.y > y !== q.y > y &&
            x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x
          )
            is = !is;
        });
        return is;
      };
      for (const point of lids(to, side)) expect(inside(point)).toBe(true);
      for (const point of lids(square(seenFace()), side))
        expect(inside(affinePoint(map, point))).toBe(true);
      for (const brow of parts?.brows ?? [])
        for (const point of brow.slice(5))
          expect(inside(point), side).toBe(false);
    }
  });

  it('lay one alone, and a smaller copy of theirs the same', () => {
    const [from, to] = [square(seenFace(), 2000), square(shut(seenFace()))];
    expect(layEyes(from, to, ['right'])).toHaveLength(1);
    const laid = layEyes(from, to) ?? [];
    const half = eyesAt(
      laid,
      { width: 2000, height: 2000 },
      { width: 1000, height: 1000 },
    );
    const at = affinePoint(laid[0].map, { x: 800, y: 900 });
    const same = affinePoint(half[0].map, { x: 400, y: 450 });
    expect(far(at, same)).toBeLessThan(1e-6);
  });
});

describe('their pixels', () => {
  /** Skin of a light, with eyes painted on it: a dark round on white. */
  const painted = (
    face: FaceIn,
    box: { x: number; y: number; width: number; height: number },
    light: readonly [number, number, number],
    slope = 0,
  ): PartOf => {
    const data = new Uint8ClampedArray(box.width * box.height * 4);
    const eyes = EYE_SIDES.map((side) => {
      const all = lids(face, side);
      return {
        x: (all[0].x + all[8].x) / 2,
        y: (all[4].y + all[12].y) / 2,
        r: far(all[4], all[12]) / 2,
        w: far(all[0], all[8]) / 2,
      };
    });
    for (let y = 0; y < box.height; y++)
      for (let x = 0; x < box.width; x++) {
        const [px, py] = [x + box.x + 0.5, y + box.y + 0.5];
        const shade = 1 + slope * (px / face.of.width - 0.5);
        const eye = eyes.find(
          (e) =>
            e.r > 4 && ((px - e.x) / e.w) ** 2 + ((py - e.y) / e.r) ** 2 < 1,
        );
        const dark = eye && Math.hypot(px - eye.x, py - eye.y) < eye.r * 0.7;
        const color = dark ? [30, 26, 24] : eye ? [235, 235, 235] : light;
        for (let c = 0; c < 3; c++)
          data[(y * box.width + x) * 4 + c] =
            color[c] * (eye ? light[1] / 150 : 1) * shade;
        data[(y * box.width + x) * 4 + 3] = 255;
      }
    return { ...box, data };
  };

  it('come to where the closed ones are, in the light of the face they go on', () => {
    const from = square(seenFace({ size: 0.45, tilt: 8 }), 1600);
    const to = square(shut(seenFace()));
    const laid = layEyes(from, to) ?? [];
    const box = boxOfEyes(laid, to.of);
    const there = sourceOfEyes(laid, box, from.of);
    if (!there) throw new Error('nothing there');
    const own = painted(to, box, [190, 150, 120]);
    const { pixels, edge } = eyePixels(
      laid,
      own,
      painted(from, there, [95, 75, 60]),
    );
    expect([pixels.width, pixels.height]).toEqual([box.width, box.height]);
    const at = ({ x, y }: Point) => {
      const i =
        ((Math.round(y) - box.y) * box.width + Math.round(x) - box.x) * 4;
      return [...pixels.data.slice(i, i + 3)];
    };
    for (const { side, map, place } of laid) {
      const all = lids(from, side);
      const pupil = affinePoint(map, {
        x: (all[0].x + all[8].x) / 2,
        y: (all[4].y + all[12].y) / 2,
      });
      expect(Math.max(...at(pupil)), side).toBeLessThan(60);
      // Half as light as this face, its skin is as light as it now.
      for (const [c, light] of [190, 150, 120].entries())
        expect(Math.abs(at(place[0])[c] - light)).toBeLessThan(6);
    }
    expect(edge).toBeLessThan(2);
  });

  it('say how far apart the two are along the edge: a frame of glasses crosses it', () => {
    const to = square(shut(seenFace()));
    const from = square(seenFace());
    const laid = layEyes(from, to) ?? [];
    const box = boxOfEyes(laid, to.of);
    const theirs = painted(from, box, [190, 150, 120]);
    const [{ place }] = laid;
    const top = Math.min(...place.map(({ y }) => y));
    for (let y = Math.round(top) - 4; y < top + 6; y++)
      for (let x = 0; x < box.width; x++)
        theirs.data.set([10, 10, 10], ((y - box.y) * box.width + x) * 4);
    const own = painted(to, box, [190, 150, 120]);
    expect(eyePixels(laid, own, theirs).edge).toBeGreaterThan(20);
  });
});
