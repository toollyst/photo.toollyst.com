import {
  type Area,
  applyAffine,
  type FormValues,
  multiplyAffine,
  type Size,
  sheetOf,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import { type Reframe, reframeStep, type Step } from '../../src';
import { turnedCopy, turnLinear } from '../../src/canvas/canvas-turn';
import { sentStep } from '../../src/mask/mask-sent';
import { EMPTY } from '../fixtures';

/*
 * A part of the photo moved or copied (docs/build/items/S-29.md) stays as it
 * was put whatever the canvas does: turned and mirrored it is the same
 * picture turned, and cropped where it came from it is all there still.
 */

type Matrix = Parameters<typeof applyAffine>[0];

/** How a copy lands: made larger, then turned. */
const lands = (copy: { across: number; down: number; angle: number }) => {
  const [a, b, c, d] = turnLinear({ mirror: false, degrees: copy.angle });
  const [x, y] = [copy.across / 100, copy.down / 100];
  return [a * x, b * x, c * y, d * y, 0, 0] as Matrix;
};

describe('a copy on a canvas that turns', () => {
  const COPIES = [
    { across: 100, down: 100, angle: 0 },
    { across: 60, down: 60, angle: 35 },
    { across: -60, down: 60, angle: 35 },
    { across: 80, down: -80, angle: -160 },
  ];
  const TURNS = [
    { mirror: false, degrees: 90 },
    { mirror: false, degrees: 3.5 },
    { mirror: true, degrees: 0 },
    { mirror: true, degrees: -47 },
    { mirror: true, degrees: 180 },
  ];
  it.each(COPIES.flatMap((copy) => TURNS.map((turn) => [copy, turn] as const)))(
    '%o, %o: is that picture turned',
    (copy, turn) => {
      const canvas = [...turnLinear(turn), 0, 0] as unknown as Matrix;
      const now = lands(turnedCopy(copy, turn));
      for (const [x, y] of [
        [1, 0],
        [0, 1],
        [0.3, -0.8],
      ]) {
        const [cx, cy] = applyAffine(canvas, x, y);
        const [ax, ay] = applyAffine(now, cx, cy);
        const [bx, by] = applyAffine(multiplyAffine(canvas, lands(copy)), x, y);
        expect(ax).toBeCloseTo(bx, 6);
        expect(ay).toBeCloseTo(by, 6);
      }
    },
  );

  it('of two sizes trades them by a quarter turn', () => {
    const copy = { across: 200, down: 50, angle: 0 };
    expect(turnedCopy(copy, { mirror: false, degrees: 90 })).toEqual({
      across: 50,
      down: 200,
      angle: 0,
    });
  });
});

const PHOTO: Size = { width: 1000, height: 600 };
/** What is moved lies at the left, 100–300 across. */
const AREA: Area = {
  parts: [
    {
      op: 'add',
      shape: {
        kind: 'lasso',
        path: [
          {
            closed: true,
            points: [
              { x: 0.1, y: 0.2 },
              { x: 0.3, y: 0.25 },
              { x: 0.2, y: 0.5 },
            ],
          },
        ],
      },
    },
  ],
  feather: 1,
  invert: false,
};
const moved = (values: FormValues = {}): Step => ({
  id: 'step',
  toolId: 'layer:patch',
  enabled: true,
  values: {
    mode: 'move',
    byX: 60,
    byY: 0,
    mask: 'area',
    maskSelection: AREA,
    ...values,
  } as FormValues,
});
const cropTo = (x: number, width: number): [Reframe, Reframe] => {
  const to = { width, height: PHOTO.height };
  return [
    { from: PHOTO, to, at: { x: -x, y: 0 } },
    { from: to, to: PHOTO, at: { x, y: 0 } },
  ];
};

describe('what is moved, its place cropped off', () => {
  it('is kept whole while some of it is off the canvas, and only then', () => {
    const [away, back] = cropTo(200, 800);
    const cropped = reframeStep(moved(), away);
    const sheet = sheetOf(cropped.values);
    if (!sheet) throw new Error('nothing kept');
    // Where all of it lies on the canvas now, in pixels, its soft edge too.
    const left = sheet.box.x * 800;
    const right = (sheet.box.x + sheet.box.width) * 800;
    expect(left).toBeGreaterThan(-115);
    expect(left).toBeLessThan(-100);
    expect(right).toBeGreaterThan(100);
    expect(right).toBeLessThan(115);
    // The same corner, on the sheet.
    const shape = sheet.area.parts[0].shape;
    if (shape.kind !== 'lasso') throw new Error(shape.kind);
    const corner = shape.path[0].points[0];
    expect(left + corner.x * (right - left)).toBeCloseTo(-100, 3);

    const again = reframeStep(cropped, back);
    expect(sheetOf(again.values)).toBeNull();
    expect('whole' in again.values).toBe(false);
    // One wholly on the canvas keeps nothing.
    expect('whole' in reframeStep(moved(), cropTo(50, 900)[0]).values).toBe(
      false,
    );
  });

  it('is that of the mask it was made of only', () => {
    const cropped = reframeStep(moved(), cropTo(200, 800)[0]);
    const mask = cropped.values.maskSelection as Area;
    const changed = {
      ...cropped.values,
      maskSelection: { ...mask, feather: 9 },
    };
    expect(sheetOf(changed)).toBeNull();
  });

  it('is nothing to a patch, which covers its place, nor to another photo', () => {
    const [away] = cropTo(200, 800);
    expect('whole' in reframeStep(moved({ mode: 'patch' }), away).values).toBe(
      false,
    );
    const sent = sentStep(EMPTY, reframeStep(moved(), away));
    expect(sent && 'whole' in sent.values).toBe(false);
  });
});
