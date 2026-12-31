import { editStepProp, insertStep, snapSceneOf } from '@photo/doc';
import { layersMade } from '@photo/engine';
import { describe, expect, test, vi } from 'vitest';

import { type Photo, stepHandles, stepPlaces } from '../../src/entities/photo';
import {
  lastInFrame,
  maskHandles,
  placedItems,
} from '../../src/features/canvas-handles';

vi.mock('@photo/engine', async (original) => {
  const engine = await original<typeof import('@photo/engine')>();
  return { ...engine, layersMade: vi.fn(engine.layersMade) };
});

const asked = vi.mocked(layersMade);
/** How many steps' layers were made, not given again, since `seen`. */
const madeSince = (seen: ReadonlySet<unknown>) =>
  new Set(asked.mock.results.map(({ value }) => value)).difference(seen).size;
const seenNow = () => new Set<unknown>(asked.mock.results.map((r) => r.value));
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

    const before = seenNow();
    expect(before.size).toBeGreaterThanOrEqual(40);
    const moved = editStepProp(photo, id, handles?.path ?? '', box, {
      frame: FRAME,
    });
    const after = lookAt({ ...photo, ...moved } as Photo, id);
    expect(after?.value).toMatchObject({ x: 0.4 });
    expect(madeSince(before)).toBe(1);

    // Drawn again with nothing of it changed (a picture came in): none.
    const drawn = seenNow();
    lookAt({ ...photo, ...moved } as Photo, id);
    expect(madeSince(drawn)).toBe(0);
  });
});

describe('what can be picked', () => {
  const list = (photo: Photo) =>
    placedItems(photo, photo.steps.length - 1, FRAME, () => 0);
  /** Worked out with nothing kept: groups of its own. */
  const anew = (photo: Photo) =>
    list({ ...photo, groups: { ...photo.groups } });

  test('is the same kept over a change as looked for again', () => {
    let photo = photoOf(12);
    const ids = photo.steps.map(({ id }) => id);
    const change = (i: number, by: object) => {
      photo = {
        ...photo,
        steps: photo.steps.map((step, k) =>
          k === i ? { ...step, ...by } : step,
        ),
      };
      expect(list(photo)).toEqual(anew(photo));
      return list(photo);
    };
    expect(list(photo)).toEqual(anew(photo));
    const at = (id: string) => photo.steps.findIndex((step) => step.id === id);
    const moved = change(5, {
      values: {
        ...photo.steps[5].values,
        placement: { x: 0.7, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
      },
    });
    expect(
      moved.find(({ stepId }) => stepId === ids[5])?.placement.x,
    ).toBeCloseTo(0.7);
    expect(
      change(3, { enabled: false }).map(({ stepId }) => stepId),
    ).not.toContain(ids[3]);
    expect(change(3, { enabled: true })).toHaveLength(moved.length);
    expect(
      change(4, { locked: true }).filter(({ locked }) => locked),
    ).toHaveLength(1);
    // A crop over some of them: those under it are listed no more.
    const under = change(6, { toolId: 'layer:crop', values: {} });
    expect(under.length).toBeLessThan(moved.length);
    expect(under.some(({ stepId }) => at(stepId) < 6)).toBe(false);
    change(2, { enabled: false });
  });
});
