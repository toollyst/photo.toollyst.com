import { describe, expect, it } from 'vitest';

import { faceBend, faceChange } from '../../../src/layers/face/field';
import { faceMap, PLAIN_FACE } from '../../../src/layers/face/map';
import {
  FACE_POINT_COUNT,
  faceBox,
  faceParts,
  facePoints,
} from '../../../src/layers/face/points';
import { readCells } from '../../../src/warp/field';
import { FACE } from './drawn-face';

describe('face points', () => {
  it('keeps the outline, eyes, lips and nose of a found face', () => {
    const landmarks = Array.from({ length: 478 }, (_, i) => ({
      x: i / 478,
      y: 0.5,
    }));
    const points = facePoints(landmarks);
    expect(points).toHaveLength(FACE_POINT_COUNT * 2);
    // The first kept point is landmark 10, the top of the forehead.
    expect(points[0]).toBeCloseTo(10 / 478, 4);
  });

  it('reads them back as parts in pixels, and their box', () => {
    const parts = faceParts(FACE, 1000, 1000);
    expect(parts?.oval).toHaveLength(36);
    expect(parts?.oval[18].y).toBeCloseTo(700);
    expect(faceParts([1, 2], 10, 10)).toBeNull();
    expect(faceBox(FACE)).toEqual({ x: 0.35, y: 0.3, width: 0.3, height: 0.4 });
  });
});

describe('faceBend', () => {
  it('is nothing when nothing is set, or there is no face', () => {
    expect(faceBend(FACE, PLAIN_FACE, 1000, 1000)).toBeNull();
    expect(faceBend([], { ...PLAIN_FACE, width: -30 }, 1000, 1000)).toBeNull();
    // Off the picture altogether.
    const away = FACE.map((n) => n + 3);
    expect(
      faceBend(away, { ...PLAIN_FACE, eyeSize: 30 }, 1000, 1000),
    ).toBeNull();
  });

  it('is what the rules say, over the part they are felt in alone', () => {
    // A small face far off the middle of a 24 MP photo.
    const [width, height] = [6000, 4000];
    const small = FACE.map((n, i) => (i % 2 ? 0.7 : 0.15) + (n - 0.5) * 0.2);
    for (const shape of [
      { eyeSize: 60 },
      { width: -50, jawline: -50 },
      { smile: 60, noseWidth: -60 },
    ]) {
      const all = { ...PLAIN_FACE, ...shape };
      const map = faceMap(small, all, width, height);
      const bend = faceBend(small, all, width, height);
      if (!map || !bend) throw new Error('nothing moves');
      const { box, field } = bend;
      const [wide, high] = [box.right - box.left, box.bottom - box.top];
      expect(wide).toBeLessThan(2400);
      let moved = 0;
      for (let y = box.top; y < box.bottom; y += 11) {
        for (let x = box.left; x < box.right; x += 11) {
          const from = map.shows({ x: x + 0.5, y: y + 0.5 });
          const at = (values: Float32Array) =>
            readCells(
              values,
              field.width,
              field.height,
              ((x + 0.5 - box.left) * field.width) / wide,
              ((y + 0.5 - box.top) * field.height) / high,
            );
          const dx = (at(field.dx) * wide) / field.width;
          const dy = (at(field.dy) * high) / field.height;
          expect(Math.abs(from.x - x - 0.5 - dx)).toBeLessThan(0.3);
          expect(Math.abs(from.y - y - 0.5 - dy)).toBeLessThan(0.3);
          moved = Math.max(moved, Math.hypot(dx, dy));
        }
      }
      expect(moved).toBeGreaterThan(3);
    }
  });
});

describe('faceChange', () => {
  it('tells how far each part moves, in % of the face width', () => {
    const change = (shape: Partial<typeof PLAIN_FACE>) =>
      faceChange(FACE, { ...PLAIN_FACE, ...shape }, 1000, 1000);
    expect(change({})).toEqual({ outline: 0, eyes: 0, nose: 0, mouth: 0 });
    const slim = change({ width: -25 });
    expect(slim.outline).toBeGreaterThan(1);
    expect(slim.outline).toBeLessThan(5);
    // A smile moves the mouth, visibly at "a little", not the outline.
    const smile = change({ smile: 25 });
    expect(smile.mouth).toBeGreaterThan(1);
    expect(smile.outline).toBeLessThan(0.5);
    expect(change({ eyeSize: 20 }).eyes).toBeGreaterThan(0.5);
    expect(change({ noseWidth: -40 }).nose).toBeGreaterThan(0.5);
  });
});
