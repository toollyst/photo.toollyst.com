import { describe, expect, it } from 'vitest';

import {
  type BodyShape,
  bodyGoes,
  bodyMoves,
} from '../../src/layers/body/field';
import { bodyHandles } from '../../src/layers/body/handles';
import { faceHandles } from '../../src/layers/face/handles';
import { type FaceShape, mapFace, PLAIN_FACE } from '../../src/layers/face/map';
import { apartOnScreen, draggedTo } from '../../src/layers/handles';
import { bodyAt } from '../../testing/bodies';
import { seenFace } from './face/real-face';

/** A face in a 24 MP photo, a third of it wide. */
const SIDE = 4900;
const PX = 4;

describe('the places on a face', () => {
  it('stay under the hand, as far as their settings go', () => {
    for (const seen of [{}, { aside: 30, tilt: 20 }, { nod: 20, tilt: -100 }]) {
      const found = faceHandles(seenFace(seen), SIDE, SIDE, true);
      if (!found) throw new Error('no face');
      const { face, handles } = found;
      const start: FaceShape = {
        ...PLAIN_FACE,
        eyesApart: true,
        width: -20,
        smile: 15,
      };
      const goes = (set: Partial<FaceShape>) => {
        const map = mapFace(face, { ...start, ...set });
        return map ? map.goes : (p: { x: number; y: number }) => p;
      };
      for (const handle of handles) {
        for (const to of [-60, 25, 70]) {
          // Where it is with its settings there: that is where the hand is.
          const wanted = Object.fromEntries(
            handle.drags.map(({ key }, i) => [key, i ? -to / 2 : to]),
          );
          const target = goes(wanted)(handle.at);
          const set = draggedTo(handle, start, goes, target);
          const at = goes(set)(handle.at);
          const off = Math.hypot(at.x - target.x, at.y - target.y) / PX;
          expect(off, `${handle.id} ${to}`).toBeLessThan(3);
        }
        // Farther than it goes: as far as it goes.
        const [{ key, along }] = handle.drags;
        const far = {
          x: handle.at.x + along.x * SIDE,
          y: handle.at.y + along.y * SIDE,
        };
        expect(draggedTo(handle, start, goes, far)[key], handle.id).toBe(100);
      }
    }
  });

  it('are of the right side, however the photo was turned', () => {
    const of = (tilt: number) => {
      const found = faceHandles(seenFace({ tilt }), 1000, 1000);
      return Object.fromEntries(
        (found?.handles ?? []).map(({ id, at }) => [id, at]),
      );
    };
    const upright = of(0);
    expect(upright['cheek-right'].x).toBeGreaterThan(upright['cheek-left'].x);
    expect(upright['mouth-right'].x).toBeGreaterThan(upright['mouth-left'].x);
    expect(upright['nose-right'].x).toBeGreaterThan(upright['nose-left'].x);
    expect(upright.chin.y).toBeGreaterThan(upright.forehead.y);
    // A quarter turn to the right: the chin is on the left.
    const turned = of(90);
    expect(turned.chin.x).toBeLessThan(turned.forehead.x);
    expect(turned['cheek-right'].y).toBeGreaterThan(turned['cheek-left'].y);
  });

  it('are none without a face', () => {
    expect(faceHandles([], 100, 100)).toBeNull();
  });
});

describe('the places on a body', () => {
  const NONE: BodyShape = {
    shoulders: 0,
    arms: 0,
    waist: 0,
    hips: 0,
    thighs: 0,
    legs: 0,
  };

  it('stay under the hand', () => {
    const points = bodyAt(0.5, 0.1, 0.8);
    const handles = bodyHandles(points, SIDE, SIDE);
    expect(handles.map(({ id }) => id)).toContain('waist-left');
    const goes = (set: Partial<BodyShape>) => (p: { x: number; y: number }) =>
      bodyGoes(bodyMoves(points, { ...NONE, ...set }, SIDE, SIDE), p);
    for (const handle of handles) {
      for (const to of [-60, 25, 70]) {
        const [{ key }] = handle.drags;
        const target = goes({ [key]: to })(handle.at);
        const set = draggedTo(handle, NONE, goes, target);
        const at = goes(set)(handle.at);
        const off = Math.hypot(at.x - target.x, at.y - target.y) / PX;
        expect(off, `${handle.id} ${to}`).toBeLessThan(3);
      }
    }
  });

  it('are none without a body', () => {
    expect(bodyHandles([], 100, 100)).toEqual([]);
  });
});

describe('apartOnScreen', () => {
  it('leaves out what is too near one before it', () => {
    const at = [0, 10, 25, 40, 47].map((x) => ({ x, y: 0 }));
    expect(apartOnScreen(at, (p) => p, 20).map(({ x }) => x)).toEqual([
      0, 25, 47,
    ]);
  });
});
