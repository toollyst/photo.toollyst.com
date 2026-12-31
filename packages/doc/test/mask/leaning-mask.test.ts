import {
  type Area,
  applyAffine,
  type Placement,
  placementAffine,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  type LeaningMask,
  leaningMask,
  type PhotoDocument,
  placeLeaningMask,
  type Step,
  settleOn,
  TURN_TOOL,
} from '../../src';
import { withMovedMasks } from '../../src/mask/linked-mask';
import { EMPTY } from '../fixtures';

/*
 * A layer's rectangle or ellipse mask on a photo that was straightened: a
 * turned box to move and size, level again with the photo.
 */

const PHOTO = { width: 1200, height: 800 };
const AREA = { x: 0.3, y: 0.25, width: 0.2, height: 0.4 };

const masked = (mask: string): PhotoDocument => ({
  ...EMPTY,
  steps: [
    {
      id: 'tone',
      toolId: 'layer:adjust',
      enabled: true,
      values: { mask, maskArea: AREA },
    },
  ],
});

const turned = (photo: PhotoDocument, angle: number): PhotoDocument =>
  settleOn(
    photo,
    {
      label: '',
      steps: [
        {
          id: 'turn',
          toolId: TURN_TOOL,
          enabled: true,
          values: { angle, edges: 'expand' },
        },
        ...photo.steps.filter(({ id }) => id !== 'turn'),
      ],
      selection: photo.selection,
      result: undefined,
    },
    PHOTO,
  );

const layerIn = (photo: PhotoDocument) => {
  const step = photo.steps.find(({ id }) => id === 'tone');
  const tool = getTool('layer:adjust');
  if (!step || !tool) throw new Error('no layer');
  return { step, values: valuesOf(tool, step) };
};

/** How large a photo stood up by `angle` with its corners kept is. */
const frameAt = (angle: number) => {
  const r = (Math.abs(angle) * Math.PI) / 180;
  return {
    width: Math.round(1200 * Math.cos(r) + 800 * Math.sin(r)),
    height: Math.round(1200 * Math.sin(r) + 800 * Math.cos(r)),
  };
};

const withMask = (photo: PhotoDocument, area: Area): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) =>
    step.id === 'tone'
      ? { ...step, values: { ...step.values, maskSelection: area } }
      : step,
  ),
});

const boxOf = (made: LeaningMask | null) => {
  if (!made) throw new Error('not leaning');
  return made.placement;
};

describe('a frame mask that leans', () => {
  const frame = frameAt(12);

  it.each(['rect', 'ellipse'])(
    'is a turned box as large as it was: %s',
    (kind) => {
      const { values } = layerIn(turned(masked(kind), 12));
      expect(values.mask).toBe('area');
      const made = leaningMask(values.maskSelection as Area, frame);
      expect(made?.shape).toBe(kind);
      const { rotation, width, height } = boxOf(made);
      expect(rotation).toBeCloseTo(12, 6);
      expect(width * frame.width).toBeCloseTo(240, 0);
      expect(height * frame.height).toBeCloseTo(320, 0);
    },
  );

  it('is put where a hand puts it, and is level when the photo is', () => {
    const photo = turned(masked('ellipse'), 12);
    const area = layerIn(photo).values.maskSelection as Area;
    const box = boxOf(leaningMask(area, frame));
    // As a hand's box comes back: its angle rounded.
    const to: Placement = {
      ...box,
      x: box.x + 0.1,
      width: box.width / 2,
      rotation: Math.round(box.rotation * 100) / 100,
    };
    const placed = placeLeaningMask(area, to, frame);
    if (!placed) throw new Error('not placed');
    const now = boxOf(leaningMask(placed, frame));
    for (const [u, v] of [
      [0, 0],
      [1, 1],
      [0, 1],
    ]) {
      const [x, y] = applyAffine(placementAffine(now, frame), u, v);
      const [wx, wy] = applyAffine(placementAffine(to, frame), u, v);
      expect(Math.hypot(x - wx, y - wy)).toBeLessThan(0.1);
    }
    const level = layerIn(turned(withMask(photo, placed), 0)).values;
    expect(level.mask).toBe('ellipse');
    const { width, height } = level.maskArea as typeof AREA;
    expect(width).toBeCloseTo(AREA.width / 2, 6);
    expect(height).toBeCloseTo(AREA.height, 6);
  });

  it('turned by hand it keeps that turn, a box still', () => {
    const photo = turned(masked('rect'), 12);
    const area = layerIn(photo).values.maskSelection as Area;
    const box = boxOf(leaningMask(area, frame));
    const placed = placeLeaningMask(area, { ...box, rotation: 40 }, frame);
    if (!placed) throw new Error('not placed');
    const level = layerIn(turned(withMask(photo, placed), 0)).values;
    expect(level.mask).toBe('area');
    expect(
      boxOf(leaningMask(level.maskSelection as Area, PHOTO)).rotation,
    ).toBeCloseTo(28, 6);
  });

  it('goes with its layer moved as one, and is level again after', () => {
    const photo = turned(masked('rect'), 12);
    const { step } = layerIn(photo);
    const moved: Step = withMovedMasks(
      step,
      (x, y) => [
        Math.round((x + 0.1) * 1e6) / 1e6,
        Math.round((y - 0.05) * 1e6) / 1e6,
      ],
      frame,
    );
    const was = boxOf(
      leaningMask(layerIn(photo).values.maskSelection as Area, frame),
    );
    const now = boxOf(leaningMask(moved.values.maskSelection as Area, frame));
    expect(now.x - was.x).toBeCloseTo(0.1, 5);
    expect(now.y - was.y).toBeCloseTo(-0.05, 5);
    const level = turned(
      withMask(photo, moved.values.maskSelection as Area),
      0,
    );
    expect(layerIn(level).values.mask).toBe('rect');
  });

  it('is not one made of anything else', () => {
    expect(leaningMask(null, frame)).toBeNull();
    const pixels: PhotoDocument = {
      ...masked('pixels'),
      steps: [
        {
          id: 'tone',
          toolId: 'layer:adjust',
          enabled: true,
          values: { mask: 'pixels', maskImage: 'made' },
        },
      ],
    };
    const { values } = layerIn(turned(pixels, 12));
    expect(leaningMask(values.maskSelection as Area, frame)).toBeNull();
  });
});
