import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  insertStep,
  type PhotoDocument,
  setToolProp,
  settle,
  setWideLens,
  setWideLines,
  TURN_TOOL,
  WIDE_ANGLE_TOOL,
  wholeOf,
  wideAngleStep,
  wideCurve,
  wideLines,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const SIZE = { width: 1200, height: 800 };
const HORIZON = {
  way: 'horizontals',
  a: { x: 0.1, y: 0.25 },
  b: { x: 0.9, y: 0.3 },
} as const;
const WALL = {
  way: 'verticals',
  a: { x: 0.2, y: 0.1 },
  b: { x: 0.25, y: 0.9 },
} as const;

const wide = (photo = EMPTY): PhotoDocument =>
  after(
    photo,
    insertStep(photo, { toolId: WIDE_ANGLE_TOOL, index: 0, others: [] }),
  );
const turned = (rotate: number): PhotoDocument =>
  after(
    wide(),
    setToolProp(wide(), {
      toolId: TURN_TOOL,
      path: 'layer.rotate',
      value: rotate,
      others: [],
    }),
  );

const stepOf = (photo: PhotoDocument) => {
  const step = wideAngleStep(photo);
  if (!step) throw new Error('no wide angle');
  return step;
};
const draw = (
  photo: PhotoDocument,
  lines: Parameters<typeof setWideLines>[2],
) => settle(photo, setWideLines(photo, stepOf(photo).id, lines, SIZE) as never);

describe('lines drawn for a wide angle correction', () => {
  it('are kept as its lens bends them, and are where they were drawn', () => {
    for (const photo of [wide(), turned(90), turned(180)]) {
      const drawn = draw(photo, [HORIZON, WALL]);
      const [level, upright] = wideLines(drawn, stepOf(drawn), SIZE);
      expect(level.way).toBe('horizontals');
      expect(upright.way).toBe('verticals');
      for (const [made, of] of [
        [level, HORIZON],
        [upright, WALL],
      ] as const) {
        expect(made.a.x).toBeCloseTo(of.a.x, 4);
        expect(made.b.y).toBeCloseTo(of.b.y, 4);
        expect(made.path).toHaveLength(17);
        const curve = wideCurve(photo, stepOf(photo), of, SIZE);
        expect(made.path[8].x).toBeCloseTo(curve[8].x, 4);
        expect(made.path[8].y).toBeCloseTo(curve[8].y, 4);
      }
      // The horizon, above the middle, bows up.
      expect(level.path[8].y).toBeLessThan(0.26);
    }
  });

  it('that did not move stay the same strokes, and one is taken away', () => {
    const drawn = draw(wide(), [HORIZON, WALL]);
    const values = stepOf(drawn).values;
    const lines = wideLines(drawn, stepOf(drawn), SIZE);
    const moved = draw(drawn, [
      lines[0],
      { ...lines[1], b: { x: 0.3, y: 0.9 } },
    ]);
    expect(stepOf(moved).values.horizontals).toEqual(values.horizontals);
    expect(stepOf(moved).values.verticals).not.toEqual(values.verticals);
    expect(setWideLines(drawn, stepOf(drawn).id, lines, SIZE)).toBeNull();
    const none = draw(drawn, [lines[1]]);
    expect(stepOf(none).values.horizontals).toEqual([]);
  });

  it('run as another lens bends them once it is another, but not one traced by hand', () => {
    const drawn = draw(wide(), [HORIZON]);
    const byHand: Stroke = {
      points: [0.1, 0.8, 0.5, 0.9, 0.9, 0.8],
      size: 1,
      erase: false,
    };
    const step = stepOf(drawn);
    const both = {
      ...drawn,
      steps: drawn.steps.map((each) =>
        each === step
          ? { ...each, values: { ...each.values, lines: [byHand] } }
          : each,
      ),
    };
    const edit = setWideLens(both, step.id, { focal: 30 }, SIZE);
    const photo = settle(both, edit as never);
    const values = stepOf(photo).values as Record<string, unknown>;
    expect(values.focal).toBe(30);
    expect(values.lines).toEqual([byHand]);
    const [before] = wideLines(drawn, step, SIZE);
    const now = wideLines(photo, stepOf(photo), SIZE).find(
      ({ way }) => way === 'horizontals',
    );
    // A longer lens bends it less.
    expect(now?.path[8].y).toBeGreaterThan(before.path[8].y + 0.005);
    expect(now?.a).toEqual(before.a);
    expect(edit?.key).toBeTruthy();
  });

  it('are drawn on the picture the lens took: all of it, as it is turned', () => {
    const cropped = after(
      turned(90),
      insertStep(turned(90), {
        toolId: CROP_TOOL,
        index: 9,
        values: { area: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 } },
        others: [],
      }),
    );
    const whole = wholeOf(cropped, WIDE_ANGLE_TOOL, SIZE);
    expect(whole?.size).toEqual({ width: 800, height: 1200 });
    expect(whole?.now).toBeNull();
    expect(
      whole?.photo.steps.map(({ toolId, enabled }) => [toolId, enabled]),
    ).toEqual([
      [WIDE_ANGLE_TOOL, false],
      [TURN_TOOL, true],
      [CROP_TOOL, false],
    ]);
  });
});
