import type { CullReading } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { cullPhotos, cullVerdict, faceReasons } from '../../src';

const face = (open: number, blur: number | null, height = 0.3) => ({
  box: { x: 0.3, y: 0.2, width: 0.25, height },
  open,
  blur,
});

describe('assisted culling', () => {
  test('sets aside closed eyes and soft focus, keeps the rest', () => {
    const readings: Record<string, CullReading> = {
      good: { faces: [face(0.3, 0.9)], blur: 1.2 },
      blink: { faces: [face(0.3, 0.9), face(0.05, 1)], blur: 1.1 },
      soft: { faces: [face(0.32, 3.5)], blur: 3.8 },
      landscape: { faces: [], blur: 0.8 },
      shake: { faces: [], blur: 4.2 },
      flat: { faces: [], blur: null },
    };
    const { keep, reject, verdicts } = cullPhotos(readings);
    expect(keep).toEqual(['good', 'landscape', 'flat']);
    expect(reject).toEqual([
      { id: 'blink', reasons: ['eyes-closed'], faces: 2, blur: 0.9 },
      { id: 'soft', reasons: ['out-of-focus'], faces: 1, blur: 3.5 },
      { id: 'shake', reasons: ['out-of-focus'], faces: 0, blur: 4.2 },
    ]);
    expect(verdicts).toHaveLength(6);
  });

  test('the sharpest face counts, a tiny one isn’t judged', () => {
    // Someone sharp in front, someone soft behind: in focus.
    expect(
      cullVerdict('a', {
        faces: [face(0.3, 0.8), face(0.3, 5)],
        blur: 2.5,
      }).reasons,
    ).toEqual([]);
    // A far-off face blinking doesn't matter.
    expect(cullVerdict('b', { faces: [face(0.02, 1, 0.03)], blur: 1 })).toEqual(
      { id: 'b', reasons: [], faces: 0, blur: 1 },
    );
  });

  test('only what is asked for', () => {
    const reading = { faces: [face(0.05, 4)], blur: 4 };
    expect(cullVerdict('x', reading, { eyes: false }).reasons).toEqual([
      'out-of-focus',
    ]);
    expect(cullVerdict('x', reading, { focus: false }).reasons).toEqual([
      'eyes-closed',
    ]);
  });

  test('what is wrong with each face', () => {
    expect(faceReasons(face(0.3, 1))).toEqual([]);
    expect(faceReasons(face(0.05, 4))).toEqual(['eyes-closed', 'out-of-focus']);
    expect(faceReasons(face(0.05, null))).toEqual(['eyes-closed']);
    expect(faceReasons(face(0.05, 4), { eyes: false })).toEqual([
      'out-of-focus',
    ]);
    // Too small to be judged.
    expect(faceReasons(face(0.05, 4, 0.03))).toEqual([]);
  });
});
