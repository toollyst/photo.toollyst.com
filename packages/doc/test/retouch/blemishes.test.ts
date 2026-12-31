import type { FaceBlemish } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  blemishStep,
  blemishStroke,
  healBlemishes,
  healedBy,
  type PhotoDocument,
  sortBlemishes,
  strokesOf,
} from '../../src';

const mark = (
  x: number,
  kind: FaceBlemish['kind'] = 'sore',
  strength = 0.3,
): FaceBlemish => ({
  x,
  y: 0.4,
  size: 0.01,
  strength,
  kind,
  fine: false,
  sure: 2,
  face: 0,
});

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};
const FRAME = { width: 1200, height: 800 };

const healed = (photo: PhotoDocument, xs: number[]) => {
  const made = healBlemishes(
    photo,
    { strokes: xs.map((x) => blemishStroke(mark(x))), after: null },
    [],
  );
  if (!made) throw new Error('Nothing was healed.');
  return { ...photo, ...made } as PhotoDocument;
};

describe('healing blemishes', () => {
  it('is one layer, whose strokes say which are healed', () => {
    const photo = healed(EMPTY, [0.2, 0.3]);
    const step = blemishStep(photo);
    expect(step?.toolId).toBe('layer:heal');
    const strokes = step ? strokesOf(step) : [];
    expect(healedBy(strokes, mark(0.3), FRAME)).toBe(1);
    expect(healedBy(strokes, mark(0.302), FRAME)).toBe(1);
    expect(healedBy(strokes, mark(0.33), FRAME)).toBe(-1);
    // Wider than the mark, in % of the shorter side.
    expect(strokes[0].size).toBeCloseTo(1.5);
  });

  it('goes over its layer, and goes with the last of them', () => {
    const photo = healed(EMPTY, [0.2, 0.3]);
    const again = healed(photo, [0.2]);
    expect(again.steps).toHaveLength(1);
    expect(again.steps[0].id).toBe(photo.steps[0].id);
    expect(healed(again, []).steps).toEqual([]);
    expect(healBlemishes(EMPTY, { strokes: [], after: null }, [])).toBeNull();
    // The step it was found over is gone.
    expect(
      healBlemishes(
        EMPTY,
        { strokes: [blemishStroke(mark(0.2))], after: 'gone' },
        [],
      ),
    ).toBeNull();
  });

  it('leaves moles and freckles unless they are asked for', () => {
    const marks = [mark(0.2), mark(0.3, 'mole'), mark(0.4, 'sore', 0.031)];
    const at = (sensitivity: number, own: boolean) => {
      const { healed: is, left } = sortBlemishes(marks, { sensitivity, own });
      return [is.map(({ x }) => x), left.map(({ x }) => x)];
    };
    expect(at(65, false)).toEqual([[0.2], [0.3]]);
    expect(at(65, true)).toEqual([[0.2, 0.3], []]);
    expect(at(100, false)).toEqual([[0.2, 0.4], [0.3]]);
  });
});
