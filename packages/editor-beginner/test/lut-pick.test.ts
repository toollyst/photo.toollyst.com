import { jobsOf, ownStep, type Step } from '@photo/doc';
import {
  type KeptLut,
  type Photo,
  registerTools,
  usePhotoStore,
  useProposalStore,
} from '@photo/editor';
import { beforeEach, describe, expect, test, vi } from 'vitest';

import { lutTarget } from '../src/features/add-items/model/over';
import {
  begin,
  end,
  isGone,
  isStill,
  lutLook,
  pickLutFor,
  placeIn,
  pressLut,
  pressNoLut,
  useLutPick,
} from '../src/shared/model/lut-pick';
import { type LookedAt, useLooks } from '../src/shared/model/stage/looks';

/*
 * Picking a LUT: for the place it was opened for, whatever is done to the
 * photo meanwhile. Looking at one is no edit; the last pressed goes on, and
 * all that is pressed in a row is one undo.
 */

const world = vi.hoisted(() => ({
  blank: false,
  /** What reads a kept LUT's file: null when it isn't where it was. */
  open: async (id: string): Promise<unknown> => ({
    lut: { name: id, asset: `lut-${id}` },
    assets: {},
  }),
}));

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
vi.mock('@photo/editor', async (original) => ({
  ...(await original<typeof import('@photo/editor')>()),
  openLut: (id: string) => world.open(id),
  noteLutUsed: () => {},
  smallLutOf: async () => ({
    dimensions: 3,
    size: 2,
    data: new Uint8Array(24),
  }),
  stepPictureSoon: async () => null,
}));
vi.mock('../src/shared/model/stage/counted-picture', () => ({
  isBlankBottom: async () => world.blank,
}));
vi.stubGlobal('requestAnimationFrame', (next: () => void) => setTimeout(next));

const P = 'p';
const LUT = 'layer:lut';
const step = (id: string, toolId: string, values = {}, more = {}): Step => ({
  id,
  toolId,
  values,
  enabled: true,
  ...more,
});
const kept = (id: string): KeptLut => ({
  id,
  name: id,
  path: '',
  table: `lut-${id}`,
  ref: `/luts/${id}.cube`,
  at: 0,
});

const now = () => usePhotoStore.getState().photos[P];
const luts = () =>
  now()
    .steps.filter(({ toolId }) => toolId === LUT)
    .map(({ values }) => (values.lut as { name: string }).name);
const undos = () => usePhotoStore.getState().undoStack[P]?.length ?? 0;
const settled = () => new Promise((next) => setTimeout(next, 20));
/** Text on a layer of its own. */
const text = (id: string) =>
  step(id, 'layer:text', {}, { groupId: `of-${id}` });
const show = (steps: Step[], selection: object = { kind: 'source' }) =>
  usePhotoStore.setState({
    photos: {
      [P]: {
        id: P,
        name: 'p.jpg',
        steps,
        groups: Object.fromEntries(
          steps.flatMap(({ groupId }) =>
            groupId ? [[groupId, { name: groupId, board: true }]] : [],
          ),
        ),
        selection,
        source: { width: 10, height: 10, blob: new Blob() },
        updatedAt: 0,
      } as unknown as Photo,
    },
    order: [P],
    tabs: [P],
    activeId: P,
    undoStack: {},
    redoStack: {},
  });
/** What would stand on the stage for a kept LUT, or none. */
const lookOf = async (lut: KeptLut | null) =>
  (await lutLook(P, lut)?.make(now())) as LookedAt | null | undefined;

beforeEach(() => {
  world.blank = false;
  world.open = async (id) => ({
    lut: { name: id, asset: `lut-${id}` },
    assets: {},
  });
  useLutPick.setState({ picks: {}, reading: null, gone: new Set() });
  useLooks.setState({ over: null, pressed: null });
  useProposalStore.setState({ proposals: {} });
  registerTools([]);
  show([step('a', 'layer:adjust', { exposure: 10 })]);
});

describe('for the photo itself', () => {
  test('pressed one after another is one LUT and one undo, whatever time is between them', async () => {
    begin(P);
    await settled();
    for (const id of ['x', 'y', 'z']) await pressLut(P, kept(id));
    expect(luts()).toEqual(['z']);
    expect(undos()).toBe(1);
    usePhotoStore.getState().undo(P);
    expect(luts()).toEqual([]);
  });

  test('looking at one changes nothing: not the photo, nor its undo', async () => {
    begin(P);
    await settled();
    const before = now();
    const look = await lookOf(kept('x'));
    expect(look?.steps.map(({ toolId }) => toolId)).toEqual([
      'layer:adjust',
      LUT,
    ]);
    // The engine reads its small table, by an id it takes.
    const jobs = jobsOf({ ...before, ...look });
    expect(jobs.at(-1)?.layers[0].props.lut).toMatchObject({
      asset: Object.keys(look?.assets ?? {})[0],
    });
    expect(now()).toBe(before);
    expect(undos()).toBe(0);
  });

  test('what is on already is the photo as it is; none is the photo without it', async () => {
    begin(P);
    await settled();
    expect(await lookOf(null)).toBeNull();
    await pressLut(P, kept('x'));
    expect(await lookOf(kept('x'))).toBeNull();
    const none = await lookOf(null);
    expect(none?.steps.map(({ toolId }) => toolId)).toEqual(['layer:adjust']);
  });

  test('none takes it off, its layer with it, in the same undo', async () => {
    begin(P);
    await settled();
    await pressLut(P, kept('x'));
    await pressNoLut(P);
    expect(now().steps).toHaveLength(1);
    expect(undos()).toBe(1);
  });

  test('the last pressed goes on, however long the one before it takes to read', async () => {
    begin(P);
    await settled();
    let late = (_: unknown) => {};
    world.open = (id) =>
      id === 'slow'
        ? new Promise((resolve) => {
            late = resolve;
          })
        : Promise.resolve({ lut: { name: id, asset: id }, assets: {} });
    const slow = pressLut(P, kept('slow'));
    await settled();
    expect(useLutPick.getState().reading).toEqual({ photoId: P, id: 'slow' });
    await pressLut(P, kept('quick'));
    late({ lut: { name: 'slow', asset: 'slow' }, assets: {} });
    await slow;
    expect(luts()).toEqual(['quick']);
    expect(useLutPick.getState().reading).toBeNull();
  });

  test('closed while it is read, it still goes on that photo', async () => {
    begin(P);
    await settled();
    const pressed = pressLut(P, kept('x'));
    end(P);
    await pressed;
    expect(luts()).toEqual(['x']);
  });

  test('a file that is gone leaves the photo as it was, and is said of that file alone', async () => {
    begin(P);
    await settled();
    world.open = async () => null;
    await pressLut(P, kept('x'));
    expect(now().steps).toHaveLength(1);
    const { gone } = useLutPick.getState();
    expect(isGone(gone, kept('x'))).toBe(true);
    // Put in again from where it is now.
    expect(isGone(gone, { ...kept('x'), ref: '/elsewhere/x.cube' })).toBe(
      false,
    );
  });

  test('the photo pressed is the same place; another layer is not', async () => {
    show([step('a', 'layer:adjust'), text('t')], { kind: 'step', stepId: 'a' });
    begin(P);
    await settled();
    const select = (selection: object) => show([...now().steps], selection);
    select({ kind: 'source' });
    expect(isStill(P)).toBe(true);
    select({ kind: 'output' });
    expect(isStill(P)).toBe(true);
    select({ kind: 'step', stepId: 't' });
    expect(isStill(P)).toBe(false);
  });
});

describe('where there is no photo under the layers', () => {
  test('it lies on top of all of them, and the layer it made is the one the next changes', async () => {
    world.blank = true;
    show([text('t')]);
    begin(P);
    await settled();
    await pressLut(P, kept('x'));
    expect(now().steps.map(({ toolId }) => toolId)).toEqual([
      'layer:text',
      LUT,
    ]);
    // Its own layer selected doesn't end it.
    expect(isStill(P)).toBe(true);
    await pressLut(P, kept('y'));
    expect(luts()).toEqual(['y']);
    expect(undos()).toBe(1);
    // Undone: where it was first opened for.
    usePhotoStore.getState().undo(P);
    const pick = useLutPick.getState().picks[P];
    expect(placeIn(pick, now())).toEqual({ index: 1, laid: true });
  });
});

describe('for a layer', () => {
  test('one selected is changed, and the photo gets none of its own', async () => {
    const laid = step('laid', LUT, { lut: { name: 'was', asset: 'was' } });
    show([step('own', LUT), text('t'), laid], { kind: 'step', stepId: 'laid' });
    begin(P);
    await pressLut(P, kept('x'));
    const found = now().steps.find(({ id }) => id === 'laid');
    expect(found?.values.lut).toMatchObject({ name: 'x' });
    expect(ownStep(now(), LUT)?.values.lut).toBeUndefined();
    // The photo pressed under it: another place.
    show([...now().steps], { kind: 'source' });
    expect(isStill(P)).toBe(false);
  });

  test('gone meanwhile, nothing goes anywhere else', async () => {
    const laid = step('laid', LUT, { lut: { name: 'was', asset: 'was' } });
    show([text('t'), laid], { kind: 'step', stepId: 'laid' });
    begin(P);
    let late = (_: unknown) => {};
    world.open = () =>
      new Promise((resolve) => {
        late = resolve;
      });
    const pressed = pressLut(P, kept('x'));
    await settled();
    show([text('t')]);
    late({ lut: { name: 'x', asset: 'x' }, assets: {} });
    await pressed;
    expect(luts()).toEqual([]);
  });
});

describe('from the Add sheet', () => {
  const at = (photo: Photo, blank = false) => {
    const to = lutTarget(photo, blank);
    return to.kind === 'new' ? to.placeOf(photo) : to.kind;
  };

  test('the photo’s first is its own; with one, or over a layer, right over what is selected', () => {
    show([step('a', 'layer:adjust'), text('t')]);
    expect(at(now())).toBe('whole');
    show([step('l', LUT), text('t')]);
    expect(at(now())).toEqual({ index: 1, laid: true });
    show([text('t'), text('u')], {
      kind: 'step',
      stepId: 't',
    });
    expect(at(now())).toEqual({ index: 1, laid: true });
  });

  test('with no photo under the layers the bottom selected is all of it', () => {
    show([text('t'), text('u')]);
    expect(at(now(), true)).toBe('whole');
    show([text('t'), text('u')], {
      kind: 'step',
      stepId: 't',
    });
    expect(at(now(), true)).toEqual({ index: 1, laid: true });
  });

  test('no layer is there before one is pressed', async () => {
    show([step('l', LUT), text('t')]);
    pickLutFor(P, lutTarget(now(), false));
    begin(P);
    expect(now().steps).toHaveLength(2);
  });
});
