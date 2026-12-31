import { type AreaShape, sheetOf } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  isFound,
  isLift,
  layPatch,
  movePatch,
  type PhotoDocument,
  type PutDown,
  putDownAs,
  retouchOn,
  shapePatch,
  takesFringe,
} from '../../src';
import { landsOn, marksOf } from '../../src/retouch/retouch-marks';
import { after, EMPTY } from '../fixtures';

/*
 * What is selected lifted off the photo and put down elsewhere
 * (docs/build/items/S-29.md): one layer whatever is changed of it after.
 */

const FRAME = { width: 3000, height: 2000 };

const round: AreaShape = {
  kind: 'lasso',
  path: [
    {
      closed: true,
      points: [
        { x: 0.2, y: 0.2 },
        { x: 0.4, y: 0.2 },
        { x: 0.3, y: 0.5 },
      ],
    },
  ],
};

const found: AreaShape = {
  kind: 'pixels',
  asset: 'a',
  bounds: { x: 0.2, y: 0.2, width: 0.2, height: 0.3 },
};

const lift = (
  shape: AreaShape,
  by: { x: number; y: number },
  as?: Partial<PutDown>,
  mode: 'move' | 'extend' = 'move',
  photo: PhotoDocument = EMPTY,
) =>
  layPatch(
    photo,
    { shape, by, on: retouchOn(photo), mode, as },
    { frame: FRAME },
    [],
  );

describe('what is lifted', () => {
  it('takes only what was gone round, and fills some more round where it was', () => {
    const [step] = after(EMPTY, lift(round, { x: 30, y: 5 })).steps;
    expect(isLift(step)).toBe(true);
    expect(step.values).toMatchObject({
      mode: 'move',
      adapt: 'heal',
      byX: 30,
      byY: 5,
      scaleX: 100,
      scaleY: 100,
      turn: 0,
      fill: 'model',
      spare: 1.2,
      maskSelection: {
        parts: [{ op: 'add', shape: { kind: 'lasso' } }],
        feather: 0,
      },
    });
    expect(step.values.maskSelection).not.toHaveProperty('modify');
  });

  it('keeps its own light when its edge was found, and takes that of where it lands when it was gone round', () => {
    const ofRound = after(EMPTY, lift(round, { x: 30, y: 5 })).steps[0];
    const ofFound = after(EMPTY, lift(found, { x: 30, y: 5 })).steps[0];
    expect(ofRound.values.match).toBe(100);
    expect(ofFound.values.match).toBe(0);
    // What was behind it goes from the rim of what was found, not of what was gone round.
    expect(ofRound.values.maskDecontaminate).toBe(0);
    expect(ofFound.values.maskDecontaminate).toBe(100);
    expect(takesFringe(EMPTY, ofFound)).toBe(true);
    const mixed = {
      parts: [
        { op: 'add' as const, shape: round },
        {
          op: 'subtract' as const,
          shape: {
            kind: 'area' as const,
            area: {
              parts: [{ op: 'add' as const, shape: found }],
              feather: 0,
              invert: false,
            },
          },
        },
      ],
      feather: 0,
      invert: false,
    };
    expect(isFound(mixed)).toBe(true);
    expect(putDownAs(mixed).match).toBe(0);
    expect(
      after(EMPTY, lift(found, { x: 30, y: 5 }, { match: 40 })).steps[0],
    ).toMatchObject({ values: { match: 40 } });
  });

  it('may be made larger or turned where it is, but not left as it was', () => {
    expect(lift(round, { x: 0, y: 0 })).toBeNull();
    expect(lift(round, { x: 0, y: 0 }, { turn: 360 })).toBeNull();
    const [step] = after(
      EMPTY,
      lift(round, { x: 0, y: 0 }, { scaleX: -100 }),
    ).steps;
    expect(step.values).toMatchObject({ byX: 0, byY: 0, scaleX: -100 });
  });

  it('is put down again, larger or turned as one edit each of the same layer', () => {
    const laid = after(EMPTY, lift(round, { x: 30, y: 5 }));
    const [{ id }] = laid.steps;
    const moved = movePatch(laid, id, { x: 0, y: 0 });
    expect(moved?.label).toBe('Content-aware move');
    const next = after(laid, moved);
    expect(next.steps[0].values).toMatchObject({ byX: 0, byY: 0 });
    const turned = movePatch(next, id, { x: 3, y: 4 }, undefined, {
      scaleX: 60,
      scaleY: 60,
      turn: 30,
    });
    expect(turned?.label).toBe('Resize or turn it');
    const last = after(next, turned);
    expect(last.steps).toHaveLength(1);
    expect(last.steps[0].values).toMatchObject({
      byX: 3,
      byY: 4,
      scaleX: 60,
      turn: 30,
    });
    expect(movePatch(last, id, { x: 3, y: 4 }, undefined, { turn: 30 })).toBe(
      null,
    );
  });

  it('has more or less of the photo in it by what is gone round after, with no margin of its own', () => {
    const laid = after(EMPTY, lift(round, { x: 30, y: 5 }));
    const [{ id }] = laid.steps;
    const more: AreaShape = {
      kind: 'rect',
      rect: { x: 0.35, y: 0.2, width: 0.1, height: 0.1 },
    };
    const next = after(laid, shapePatch(laid, id, 'add', more, FRAME));
    expect(next.steps[0].values).toMatchObject({
      byX: 30,
      maskSelection: {
        parts: [
          { op: 'add', shape: { kind: 'lasso' } },
          { op: 'add', shape: more },
        ],
      },
    });
    const off: AreaShape = {
      kind: 'rect',
      rect: { x: -0.1, y: 0.2, width: 0.4, height: 0.1 },
    };
    const past = after(next, shapePatch(next, id, 'add', off, FRAME));
    // All of it is kept where some is off the canvas.
    expect(sheetOf(past.steps[0].values)?.box.x).toBeLessThan(-0.1);
  });

  it('is told to change where it was and where it lands, wherever its middle is', () => {
    const box = { x: 600, y: 400, width: 600, height: 600 };
    const by = { x: 10, y: -5 };
    for (const as of [
      { scaleX: 100, scaleY: 100, turn: 0 },
      { scaleX: -40, scaleY: 250, turn: 33 },
      { scaleX: 300, scaleY: 300, turn: -120 },
    ]) {
      const on = landsOn(box, by, as, FRAME);
      const angle = (as.turn * Math.PI) / 180;
      for (const [mx, my] of [
        [600, 400],
        [900, 700],
        [1130, 480],
      ]) {
        for (const [x, y] of [
          [600, 400],
          [1200, 1000],
          [600, 1000],
          [1000, 500],
        ]) {
          const ax = ((x - mx) * as.scaleX) / 100;
          const ay = ((y - my) * as.scaleY) / 100;
          const at = [
            mx + 200 + Math.cos(angle) * ax - Math.sin(angle) * ay,
            my - 100 + Math.sin(angle) * ax + Math.cos(angle) * ay,
          ];
          expect(at[0]).toBeGreaterThanOrEqual(on.x - 1e-6);
          expect(at[0]).toBeLessThanOrEqual(on.x + on.width + 1e-6);
          expect(at[1]).toBeGreaterThanOrEqual(on.y - 1e-6);
          expect(at[1]).toBeLessThanOrEqual(on.y + on.height + 1e-6);
        }
      }
    }
    const [moved] = after(EMPTY, lift(round, by)).steps;
    const [copied] = after(EMPTY, lift(round, by, {}, 'extend')).steps;
    const hole = marksOf(moved, FRAME);
    expect(hole?.painted).toHaveLength(2);
    // Where it was, and the margin.
    expect(hole?.painted[0].x).toBeCloseTo(600 - 24 - 1, 6);
    expect(marksOf(copied, FRAME)?.painted).toHaveLength(1);
  });
});
