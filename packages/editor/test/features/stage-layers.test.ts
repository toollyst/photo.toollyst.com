import { editStepProp, insertStep, snapSceneOf } from '@photo/doc';
import { materialize } from '@photo/engine';
import { describe, expect, test, vi } from 'vitest';

import { type Photo, stepHandles, stepPlaces } from '../../src/entities/photo';
import {
  lastInFrame,
  maskHandles,
  placedItems,
} from '../../src/features/canvas-handles';

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return { ...engine, materialize: vi.fn(engine.materialize) };
});

const made = vi.mocked(materialize);
const FRAME = { width: 6000, height: 4000 };

/** What the stage reads of the photo each time it is drawn, `stepId` selected. */
function lookAt(photo: Photo, stepId: string) {
  const index = photo.steps.findIndex(({ id }) => id === stepId);
  const step = photo.steps[index];
  placedItems(photo, lastInFrame(photo, index), FRAME, () => 0);
  snapSceneOf(photo, FRAME, [stepId]);
  maskHandles(step, FRAME);
  stepPlaces(step);
  return stepHandles(step, false, FRAME);
}

const photoOf = (count: number) => {
  let photo = {
    id: 'p',
    steps: [],
    groups: {},
    selection: { kind: 'output' },
  } as unknown as Photo;
  for (let i = 0; i < count; i++) {
    const edit = insertStep(photo, {
      toolId: 'layer:shape',
      index: i,
      others: [],
    });
    photo = { ...photo, ...edit } as Photo;
  }
  return photo;
};

describe('a layer dragged on the stage', () => {
  test('one move makes the layers of the one that moved, once, of however many', () => {
    const photo = photoOf(40);
    const { id } = photo.steps[20];
    const handles = lookAt(photo, id);
    const box = { ...(handles?.value as object), x: 0.4 };

    made.mockClear();
    const moved = editStepProp(photo, id, handles?.path ?? '', box, {
      frame: FRAME,
    });
    const after = lookAt({ ...photo, ...moved } as Photo, id);
    expect(after?.value).toMatchObject({ x: 0.4 });
    expect(made).toHaveBeenCalledTimes(1);

    // Drawn again with nothing of it changed (a picture came in): none.
    made.mockClear();
    lookAt({ ...photo, ...moved } as Photo, id);
    expect(made).not.toHaveBeenCalled();
  });
});
