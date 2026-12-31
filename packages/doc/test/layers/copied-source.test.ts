import { applyAffine, copiedThrough, type Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  copySteps,
  moveSource,
  type PhotoDocument,
  paintRetouch,
  type Reframe,
  reframeStep,
  retouchOn,
  type Step,
  settle,
  syncPartOf,
} from '../../src';
import { turnLinear } from '../../src/canvas/canvas-turn';
import { photosRead } from '../../src/photo-refs';
import { strokeMarks } from '../../src/retouch/retouch-marks';
import { eraseShape } from '../../src/retouch/retouch-strokes';
import { EMPTY } from '../fixtures';

/*
 * Where the clone stamp and the healing brush copy from (docs/build/items/
 * S-29.md): another photo, a source made larger or turned, one put where
 * something was erased since.
 */

const FRAME = { width: 3000, height: 2000 };
const seen = { frame: FRAME };
const OTHER = { id: 'other', size: { width: 4000, height: 5000 } };

const dot = (x: number, y: number, more: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 2,
  points: [x, y],
  from: { x: 0.1, y: 0.1 },
  ...more,
});

function paint(
  photo: PhotoDocument,
  stroke: Stroke,
  {
    from,
    kind = 'clone' as const,
  }: { from?: typeof OTHER; kind?: 'clone' | 'heal' } = {},
) {
  const edit = paintRetouch(
    photo,
    { kind, stroke, on: retouchOn(photo), from },
    seen,
    // Open besides: nothing of it is put in by itself.
    ['another'],
  );
  if (!edit) throw new Error('nothing painted');
  return { photo: settle(photo, edit), on: edit.result };
}
const strokesOf = (step: Step) => step.values.strokes as Stroke[];
const kinds = (photo: PhotoDocument) =>
  photo.steps.map(({ toolId }) => toolId.slice('layer:'.length));

describe('copied from another photo', () => {
  it('is a layer of that photo, as many pixels as it has, gone on with by the next', () => {
    const one = paint(EMPTY, dot(0.5, 0.5), { from: OTHER }).photo;
    expect(photosRead(one.steps)).toEqual(['other']);
    expect(one.steps[0].values.photoSize).toBe(200);
    const two = paint(one, dot(0.6, 0.5), { from: OTHER }).photo;
    expect(two.steps).toHaveLength(1);
    // From this photo again: over it, on a layer that reads no other.
    const three = paint(two, dot(0.5, 0.52)).photo;
    expect(three.steps).toHaveLength(2);
    expect(photosRead(three.steps.slice(1))).toEqual([]);
    expect(photosRead(three.steps)).toEqual(['other']);
  });

  it('reads nothing of this photo but the color round a healed one', () => {
    const stroke = dot(0.5, 0.5);
    expect(strokeMarks('clone', stroke, FRAME, undefined, true).reads).toEqual(
      [],
    );
    const healed = strokeMarks('heal', stroke, FRAME, undefined, true);
    expect(healed.reads).toEqual(healed.painted);
  });

  const TURNS = [
    { mirror: false, degrees: 90 },
    { mirror: true, degrees: 0 },
    { mirror: true, degrees: 90 },
    { mirror: false, degrees: 7 },
  ];
  it.each(TURNS)(
    'turned by %o, the same pixels of it are on the same of this',
    (turned) => {
      const [step] = paint(
        EMPTY,
        dot(0.5, 0.4, {
          fromTransform: { width: -140, height: 60, angle: 25 },
        }),
        { from: OTHER },
      ).photo.steps;
      const [a, b, c, d] = turnLinear(turned);
      // Cropped as well: what is left is 1000 × 800.
      const to = { width: 1000, height: 800 };
      const at = {
        x: 500 - (a * 1500 + c * 800),
        y: 400 - (b * 1500 + d * 800),
      };
      const how: Reframe = { from: FRAME, to, at, turned };
      const now = reframeStep(step, how);
      const [was, is] = [strokesOf(step)[0], strokesOf(now)[0]];
      expect(is.from).toEqual(was.from);
      const scaleOn = (values: Step['values'], short: number) =>
        (Number(values.photoSize) / 100) * (short / 4000);
      expect(scaleOn(now.values, 800)).toBeCloseTo(1, 9);
      const before = copiedThrough(was, FRAME, { size: OTHER.size, scale: 1 });
      const after = copiedThrough(is, to, { size: OTHER.size, scale: 1 });
      if (!before || !after) throw new Error('copies nothing');
      for (const [x, y] of [
        [400, 500],
        [412, 500],
        [400, 520],
      ]) {
        const [px, py] = applyAffine(before, x, y);
        const [qx, qy] = applyAffine(after, x, y);
        expect(qx).toBeCloseTo(a * px + c * py + at.x, 4);
        expect(qy).toBeCloseTo(b * px + d * py + at.y, 4);
      }
    },
  );

  it('turned round and back it is the very layer it was', () => {
    const [step] = paint(EMPTY, dot(0.5, 0.4), { from: OTHER }).photo.steps;
    const across = { width: FRAME.height, height: FRAME.width };
    const right: Reframe = {
      from: FRAME,
      to: across,
      at: { x: FRAME.height, y: 0 },
      turned: { mirror: false, degrees: 90 },
    };
    const left: Reframe = {
      from: across,
      to: FRAME,
      at: { x: 0, y: FRAME.height },
      turned: { mirror: false, degrees: 270 },
    };
    const turned = reframeStep(step, right);
    expect(strokesOf(turned)[0].fromTransform).toEqual({
      width: 100,
      height: 100,
      angle: 90,
    });
    expect(reframeStep(turned, left).values).toEqual(step.values);
  });
});

describe('a source made smaller or turned', () => {
  it('says how far round it what it reads goes', () => {
    const half = { width: 50, height: 50, angle: 0 };
    const { painted, reads } = strokeMarks(
      'clone',
      dot(0.5, 0.5, { fromTransform: half }),
      FRAME,
    );
    const middle = reads[0].x + reads[0].width / 2;
    expect(middle).toBeCloseTo(300, 0);
    expect(reads[0].width).toBeGreaterThan(2 * painted[0].width);
    expect(reads[0].width).toBeLessThan(2 * painted[0].width + 20);
  });
});

/** Something at (0.7, 0.7) erased, on a layer of its own. */
function erased(photo: PhotoDocument): PhotoDocument {
  const edit = eraseShape(
    photo,
    {
      shape: {
        kind: 'rect',
        rect: { x: 0.65, y: 0.65, width: 0.1, height: 0.1 },
      },
      on: retouchOn(photo),
      fill: 'model',
    },
    seen,
    [],
  );
  if (!edit) throw new Error('nothing erased');
  return settle(photo, edit);
}

describe('what is copied moved to where something was erased since', () => {
  it('has the stroke go over that, on a layer made the same way', () => {
    const { photo: painted, on } = paint(
      paint(EMPTY, dot(0.2, 0.2)).photo,
      dot(0.4, 0.4, { cover: 40 }),
    );
    const before = erased(painted);
    expect(kinds(before)).toEqual(['clone', 'inpaint']);
    const edit = moveSource(
      before,
      on,
      { from: { x: 0.7, y: 0.7 } },
      'k',
      seen,
    );
    if (!edit) throw new Error('nothing moved');
    expect(edit.key).toBe('k');
    const after = settle(before, edit);
    expect(kinds(after)).toEqual(['clone', 'inpaint', 'clone']);
    expect(strokesOf(after.steps[0])).toEqual(
      strokesOf(before.steps[0]).slice(0, 1),
    );
    expect(edit.result).toEqual({ stepId: after.steps[2].id, index: 0 });
    expect(strokesOf(after.steps[2])).toEqual([
      dot(0.4, 0.4, { cover: 40, from: { x: 0.7, y: 0.7 } }),
    ]);

    // The other one after it: its layer goes, and it is on the one there is.
    const both = settle(
      after,
      moveSource(
        after,
        { stepId: after.steps[0].id, index: 0 },
        { from: { x: 0.7, y: 0.71 } },
        undefined,
        seen,
      ) as NonNullable<ReturnType<typeof moveSource>>,
    );
    expect(kinds(both)).toEqual(['inpaint', 'clone']);
    expect(strokesOf(both.steps[1])).toHaveLength(2);
  });

  it('stays where it is when nothing was, or it would cover what was painted after it', () => {
    const { photo: painted, on } = paint(EMPTY, dot(0.4, 0.4));
    const before = erased(painted);
    const beside = moveSource(
      before,
      on,
      { from: { x: 0.3, y: 0.6 } },
      '',
      seen,
    );
    expect(beside?.result).toEqual(on);
    expect(beside?.steps).toHaveLength(2);

    const over = paint(before, dot(0.401, 0.401), { kind: 'heal' }).photo;
    const again = erased(over);
    const under = moveSource(again, on, { from: { x: 0.7, y: 0.7 } }, '', seen);
    expect(under?.result).toEqual(on);
    expect(under?.steps.map(({ id }) => id)).toEqual(
      again.steps.map(({ id }) => id),
    );
  });
});

describe('a layer that copies from another photo', () => {
  it('goes with a copy of its photo, and to no other', () => {
    const plain = paint(EMPTY, dot(0.5, 0.5)).photo;
    const { photo } = paint(plain, dot(0.3, 0.5), { from: OTHER });
    expect(kinds(photo)).toEqual(['clone', 'clone']);
    expect(photo.steps.map(syncPartOf)).toEqual(['retouch', null]);
    const twin = copySteps(photo, 'photo').steps;
    expect(photosRead(twin)).toEqual(['other']);
    const onto = copySteps(photo, 'photo', EMPTY).steps;
    expect(onto).toHaveLength(1);
    expect(photosRead(onto)).toEqual([]);
  });
});
