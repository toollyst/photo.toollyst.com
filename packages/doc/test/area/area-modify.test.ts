import { isVectorArea } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  areaJob,
  featherArea,
  invertArea,
  modifyArea,
  selectArea,
  simpleAreaMask,
} from '../../src';
import { after as apply, EMPTY } from '../fixtures';

const RECT = {
  kind: 'rect' as const,
  rect: { x: 0, y: 0, width: 0.5, height: 1 },
};

const selected = () => apply(EMPTY, selectArea(EMPTY, RECT));

describe('changing a selection (Select › Modify, Grow, Refine)', () => {
  it('keeps the changes in order and draws them', () => {
    const one = selected();
    const two = apply(one, modifyArea(one, { kind: 'expand', amount: 2 }));
    const three = apply(two, modifyArea(two, { kind: 'smooth', amount: 1 }));
    expect(three.area?.modify).toEqual([
      { kind: 'expand', amount: 2 },
      { kind: 'smooth', amount: 1 },
    ]);
    expect(areaJob(three)?.modify).toEqual(three.area?.modify);
    // Changed, it is no longer a plain rectangle or outline.
    expect(three.area && simpleAreaMask(three.area)).toBeNull();
    expect(three.area && isVectorArea(three.area)).toBe(false);
  });

  it('works on what showed once softened or inverted', () => {
    const one = selected();
    const soft = apply(one, featherArea(one, 3));
    const grown = apply(
      soft,
      modifyArea(soft, { kind: 'contract', amount: 1 }),
    );
    expect(grown.area?.parts[0].shape.kind).toBe('area');
    expect(grown.area?.feather).toBe(0);
    const inverted = apply(one, invertArea(one));
    const border = apply(
      inverted,
      modifyArea(inverted, { kind: 'border', amount: 1 }),
    );
    expect(border.area?.invert).toBe(false);
  });

  it('adding a shape keeps a changed selection whole', () => {
    const one = selected();
    const grown = apply(one, modifyArea(one, { kind: 'expand', amount: 2 }));
    const added = apply(
      grown,
      selectArea(grown, { kind: 'ellipse', rect: RECT.rect }, 'add'),
    );
    expect(added.area?.parts[0].shape.kind).toBe('area');
    expect(added.area?.modify).toBeUndefined();
  });

  it('grow and refine look at the picture as it showed', () => {
    const one = selected();
    const grown = apply(one, modifyArea(one, { kind: 'grow', tolerance: 20 }));
    expect(grown.area?.modify?.[0]).toMatchObject({
      kind: 'grow',
      tolerance: 20,
    });
    const refined = apply(
      one,
      modifyArea(one, {
        kind: 'refine',
        radius: 1,
        smooth: 10,
        contrast: 0,
        shift: 0,
      }),
    );
    expect(areaJob(refined)?.modify?.[0]).toMatchObject({ kind: 'refine' });
  });

  it('does nothing without a selection or with a change of nothing', () => {
    expect(modifyArea(EMPTY, { kind: 'expand', amount: 2 })).toBeNull();
    expect(modifyArea(selected(), { kind: 'expand', amount: 0 })).toBeNull();
  });
});

describe('new ways to select', () => {
  it('color range, focus area and quick selection keep what they look at', () => {
    for (const shape of [
      {
        kind: 'range' as const,
        select: 'skin' as const,
        colors: [],
        fuzziness: 40,
        low: 0,
        high: 100,
      },
      { kind: 'focus' as const, range: 50 },
      {
        kind: 'quick' as const,
        strokes: [{ erase: false, size: 3, points: [0.2, 0.2, 0.4, 0.4] }],
      },
    ]) {
      const area = apply(EMPTY, selectArea(EMPTY, shape)).area;
      expect(area?.parts[0].shape.kind).toBe(shape.kind);
      expect(
        areaJob(apply(EMPTY, selectArea(EMPTY, shape)))?.parts[0].shape.kind,
      ).toBe(shape.kind);
    }
    // Sampled colors need a color.
    expect(
      selectArea(EMPTY, {
        kind: 'range',
        select: 'sampled',
        colors: [],
        fuzziness: 40,
        low: 0,
        high: 100,
      }),
    ).toBeNull();
  });

  it('a painted selection is a brush mask', () => {
    const strokes = [
      { erase: false, size: 5, points: [0.1, 0.1, 0.5, 0.5] },
      { erase: true, size: 2, points: [0.3, 0.3] },
    ];
    const area = apply(
      EMPTY,
      selectArea(EMPTY, { kind: 'paint', strokes }),
    ).area;
    expect(area && simpleAreaMask(area)).toEqual({
      kind: 'brush',
      strokes,
      feather: 0,
      invert: false,
    });
  });
});
