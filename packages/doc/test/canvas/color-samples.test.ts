import { describe, expect, it } from 'vitest';

import {
  addSamples,
  moveSample,
  type PhotoDocument,
  removeSamples,
  samplesOf,
  setSampleSize,
  settleOn,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const pinned = (...places: { x: number; y: number }[]) =>
  after(EMPTY, addSamples(EMPTY, places));

describe('color samples', () => {
  it('are pinned in their order, moved by one undo a drag, and taken away', () => {
    const photo = pinned({ x: 10, y: 20 }, { x: 30.004, y: 40 });
    const [a, b] = samplesOf(photo).points;
    expect(b).toMatchObject({ x: 30, y: 40 });
    const once = moveSample(photo, a.id, { x: 12, y: 22 });
    const twice = moveSample(after(photo, once), a.id, { x: 14, y: 24 });
    expect(once?.key).toBe(twice?.key);
    const left = after(photo, removeSamples(photo, [a.id]));
    expect(samplesOf(left).points).toEqual([b]);
    expect(removeSamples(left, [a.id])).toBeNull();
    expect(after(left, removeSamples(left)).layout?.samples).toBeUndefined();
  });

  it('are read from an odd square, kept when none is left', () => {
    const photo = pinned({ x: 10, y: 20 });
    const wide = after(photo, setSampleSize(photo, 10));
    expect(samplesOf(wide).size).toBe(11);
    const none = after(wide, removeSamples(wide));
    expect(samplesOf(none)).toEqual({ points: [], size: 11 });
    expect(setSampleSize(none, 11)).toBeNull();
  });

  it('stay on their place of the photo when it is cropped', () => {
    const photo = pinned({ x: 100, y: 60 });
    const crop = {
      id: 'crop',
      toolId: 'layer:crop',
      values: {
        area: { x: 0.25, y: 0, width: 0.5, height: 1 },
        aspect: 'free',
      },
      enabled: true,
    };
    const cut: PhotoDocument = settleOn(
      photo,
      {
        label: 'Crop',
        steps: [...photo.steps, crop],
        selection: photo.selection,
        result: undefined,
      } as never,
      { width: 200, height: 100 },
    );
    expect(samplesOf(cut).points[0]).toMatchObject({ x: 50, y: 60 });
  });
});
