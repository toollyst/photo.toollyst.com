import { copiedBox, type Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  breakInstance,
  changedValues,
  copyLinked,
  editStepProps,
  type PhotoDocument,
  resetStepValues,
  type Step,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const HOME: Placement = {
  x: 0.1,
  y: 0.1,
  width: 0.2,
  height: 0.2,
  rotation: 0,
};

/** A square and a linked copy of it. */
function linked() {
  const shape = layered(EMPTY, 'layer:shape', {
    values: { shape: 'rect', placement: HOME },
  });
  const edit = copyLinked(shape.photo, shape.id, FRAME);
  return {
    of: shape.id,
    copy: edit?.result ?? '',
    photo: after(shape.photo, edit),
  };
}

const stepIn = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id) as Step;

const valuesOf = (photo: PhotoDocument, id: string) =>
  stepIn(photo, id).values as {
    placement: Placement;
    source: Placement;
  };

const moved = (photo: PhotoDocument, id: string, placement: Placement) =>
  after(photo, editStepProps(photo, id, [['layer.placement', placement]]));

describe('a linked copy', () => {
  it('has its original’s box, a little off it, and its name', () => {
    const { photo, copy } = linked();
    const { placement, source } = valuesOf(photo, copy);
    expect(source).toMatchObject(HOME);
    expect(placement).toMatchObject({ width: 0.2, height: 0.2 });
    expect(placement.x).toBeCloseTo(0.12, 6);
    expect(placement.y).toBeCloseTo(0.14, 6);
    expect(copyLinked(photo, 'none', FRAME)).toBeNull();
  });

  it('stays where it is as its original moves, and grows and turns with it about its own middle', () => {
    let { photo, of, copy } = linked();
    const before = valuesOf(photo, copy).placement;
    photo = moved(photo, of, { ...HOME, x: 0.6 });
    expect(valuesOf(photo, copy).placement).toEqual(before);
    expect(valuesOf(photo, copy).source.x).toBe(0.6);
    photo = moved(photo, of, {
      ...HOME,
      x: 0.6,
      width: 0.4,
      rotation: 30,
      flipX: true,
    });
    const { placement } = valuesOf(photo, copy);
    expect(placement).toMatchObject({
      width: 0.4,
      height: 0.2,
      rotation: 30,
      flipX: true,
    });
    expect(placement.x + placement.width / 2).toBeCloseTo(
      before.x + before.width / 2,
      6,
    );
  });

  it('sized itself, keeps its own size beside its original’s', () => {
    let { photo, of, copy } = linked();
    photo = moved(photo, copy, { ...HOME, x: 0.5, width: 0.1, height: 0.1 });
    photo = moved(photo, of, { ...HOME, height: 0.4 });
    expect(valuesOf(photo, copy).placement).toMatchObject({
      width: 0.1,
      height: 0.2,
    });
  });

  it('has a turn to go back from, no place: its values back leave it where it is', () => {
    const { photo, copy } = linked();
    expect(changedValues(photo, stepIn(photo, copy)).size).toBe(0);
    const turned = moved(photo, copy, {
      ...valuesOf(photo, copy).placement,
      rotation: 20,
    });
    const back = after(
      turned,
      resetStepValues(turned, copy, { keys: ['placement'] }, FRAME),
    );
    expect(valuesOf(back, copy)).toEqual(valuesOf(photo, copy));
  });

  it('let go of, draws the same: its layer is where it drew', () => {
    const { photo, copy } = linked();
    const { placement, source } = valuesOf(photo, copy);
    const edit = breakInstance(photo, copy, FRAME);
    const board = after(photo, edit).steps.find(
      (step) => step.groupId === edit?.result && step.toolId === 'layer:board',
    );
    expect(board?.values.placement).toEqual(
      copiedBox(placement, source, FRAME),
    );
  });
});
