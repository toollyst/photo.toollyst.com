import { heldOwn, ownStep, type Step } from '@photo/doc';
import { type Photo, usePhotoStore } from '@photo/editor';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import {
  ownLayer,
  sameOwnLayer,
  selectedLayer,
} from '../src/shared/model/layer-values';

/*
 * One layer's values for a control of its own (levels, the curve): the
 * photo's own, there or not yet, and those of a layer that is selected.
 */

vi.mock('@photo/engine', async (original) => ({
  ...(await original<typeof import('@photo/engine')>()),
  renderEngine: {
    open: async () => ({}),
    close: () => {},
    flush: () => {},
    asset: () => {},
    run: () => new Promise(() => {}),
  },
}));

const LEVELS = 'layer:levels';
const STARTS = { auto: false };
const step = (id: string, toolId: string, values = {}, more = {}): Step => ({
  id,
  toolId,
  values,
  enabled: true,
  ...more,
});
const now = () => usePhotoStore.getState().photos.p;
const show = (...steps: Step[]) =>
  usePhotoStore.setState({
    photos: {
      p: {
        id: 'p',
        name: 'p.jpg',
        steps,
        groups: {},
        selection: { kind: 'source' },
        source: { width: 10, height: 10, blob: new Blob() },
        updatedAt: 0,
      } as unknown as Photo,
    },
    order: ['p'],
    undoStack: {},
    redoStack: {},
  });
const undos = () => usePhotoStore.getState().undoStack.p?.length ?? 0;

beforeEach(() => show());

describe('the photo’s own layer', () => {
  test('before there is one has what it starts at here, and what will come into it', () => {
    show(step('a', 'layer:adjust'), step('v', 'layer:vignette'));
    const levels = ownLayer(now(), LEVELS, STARTS);
    expect(levels.values).toMatchObject({ auto: false, black: 0, white: 255 });
    // Between calibration and the vignette.
    expect(levels.into).toBe('a');
    expect(levels.after(now())).toBe('a');
    expect(levels.changed('auto')).toBe(false);
  });

  test('is added by the first value set, several of them one undo', () => {
    ownLayer(now(), LEVELS, STARTS).set({ black: 12, white: 200 });
    expect(ownStep(now(), LEVELS)?.values).toMatchObject({
      auto: false,
      black: 12,
      white: 200,
    });
    expect(undos()).toBe(1);
    const levels = ownLayer(now(), LEVELS, STARTS);
    levels.set({ black: 20, white: 210 });
    expect(ownLayer(now(), LEVELS, STARTS).values).toMatchObject({
      black: 20,
      white: 210,
    });
    expect(undos()).toBe(2);
    // So already: nothing.
    levels.set({ black: 20 });
    expect(undos()).toBe(2);
    levels.reset(['black']);
    expect(ownLayer(now(), LEVELS, STARTS).values.black).toBe(0);
    expect(ownLayer(now(), LEVELS, STARTS).changed('white')).toBe(true);
  });

  test('several dragged together are drawn as they move; set at once, they aren’t held for more', () => {
    show(step('l', LEVELS, STARTS));
    const ran = vi.spyOn(globalThis, 'setTimeout');
    /** How long the photo waits to be drawn: a moved value's next frame, or not at all. */
    const delay = () => ran.mock.calls.at(-1)?.[1];
    ownLayer(now(), LEVELS, STARTS).set({ black: 9, white: 200 });
    expect(delay()).toBe(0);
    ownLayer(now(), LEVELS, STARTS).set(
      { black: 10, white: 201 },
      { dragging: true },
    );
    expect(delay()).toBeGreaterThan(0);
    // The next of that drag is the same undo.
    ownLayer(now(), LEVELS, STARTS).set(
      { black: 11, white: 202 },
      { dragging: true },
    );
    expect(undos()).toBe(2);
    ran.mockRestore();
  });

  test('hidden, stays as it is', () => {
    show(step('l', LEVELS, { auto: false, black: 5 }, { enabled: false }));
    expect(heldOwn(now(), [LEVELS])).toHaveLength(1);
    ownLayer(now(), LEVELS, STARTS).set({ black: 40 });
    ownLayer(now(), LEVELS, STARTS).reset(['black']);
    expect(ownLayer(now(), LEVELS, STARTS).values.black).toBe(5);
    expect(undos()).toBe(0);
  });

  test('is the same while only others are moved, another once what comes into it is', () => {
    show(step('a', 'layer:adjust', { exposure: 1 }), step('l', LEVELS));
    const before = now();
    usePhotoStore.getState().editStepProp('p', 'a', 'layer.exposure', 9);
    expect(sameOwnLayer(before, now(), LEVELS)).toBe(true);
    ownLayer(now(), 'layer:tone').set({ shadows: 10 });
    expect(sameOwnLayer(before, now(), LEVELS)).toBe(false);
    const toned = now();
    ownLayer(now(), LEVELS, STARTS).set({ gamma: 2 });
    expect(sameOwnLayer(toned, now(), LEVELS)).toBe(false);
  });
});

test('a layer selected has its own values, and goes back to its layer’s defaults', () => {
  show(
    step('l', LEVELS, { auto: false, black: 9 }),
    step('m', LEVELS, { auto: false, black: 30, mask: 'ellipse' }),
  );
  const levels = selectedLayer(now(), now().steps[1]);
  expect(levels).toMatchObject({ into: 'l', values: { black: 30 } });
  levels.set({ black: 33 });
  expect(now().steps.map(({ values }) => values.black)).toEqual([9, 33]);
  selectedLayer(now(), now().steps[1]).reset(['black']);
  expect(selectedLayer(now(), now().steps[1]).values.black).toBe(0);
  expect(levels.after(now())).toBe('m');
});
