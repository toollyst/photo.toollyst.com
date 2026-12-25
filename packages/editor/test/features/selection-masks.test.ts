import { invertArea, selectArea } from '@photo/doc';
import type { AreaDraw, AreaShape } from '@photo/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

/** What was asked of the workers, in order, and how to answer it. */
type Asked = {
  how: 'outline' | 'photo';
  area: AreaDraw;
  answer: (bounds?: object | null) => Promise<void>;
};
let asked: Asked[] = [];
let kept: number[] = [];
let nextMask = 0;

const { rest } = vi.hoisted(() => ({
  rest: () => new Promise((resolve) => setTimeout(resolve)),
}));

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));
vi.mock('@photo/ui/components/toast', () => ({ toast: { add: vi.fn() } }));
vi.mock('@photo/engine', async (actual) => {
  const ask = (how: Asked['how'], area: AreaDraw) =>
    new Promise((resolve) => {
      asked.push({
        how,
        area,
        answer: async (bounds = { x: 0, y: 0, width: 5, height: 5 }) => {
          resolve({ id: ++nextMask, width: 1000, height: 1000, bounds });
          await rest();
        },
      });
    });
  return {
    ...(await actual<typeof import('@photo/engine')>()),
    renderEngine: {
      asset: () => {},
      open: async () => ({}),
      areaMask: (_: string, area: AreaDraw) => ask('photo', area),
      leaveAreaMask: () => {},
      selections: {
        whenLost: () => {},
        leaveOutline: () => {},
        outline: (area: AreaDraw) => ask('outline', area),
        mask: async (mask: unknown) => {
          kept.push((mask as { id: number }).id);
          return mask;
        },
        letGo: ({ id }: { id: number }) => {
          kept = kept.filter((each) => each !== id);
        },
        inside: async (_: unknown, x: number) => x < 500,
      },
    },
  };
});

const { toast } = await import('@photo/ui/components/toast');
const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { useTools } = await import('../../src/shared/tools');
const { useHeldMasks, watchMask } = await import(
  '../../src/features/area-selection/model/masks'
);
const { invertByHand, pushSelection, selectByHand } = await import(
  '../../src/features/area-selection/model/by-hand'
);
const { selectEverything } = await import(
  '../../src/features/area-selection/model/select-all'
);
const { selectionHolds } = await import(
  '../../src/features/area-selection/model/holds'
);

const store = () => usePhotoStore.getState();

const photo = (id: string): Photo => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 1000,
    height: 1000,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

const BOX: AreaShape = {
  kind: 'rect',
  rect: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 },
};
const COLOR: AreaShape = {
  kind: 'color',
  x: 0.5,
  y: 0.5,
  tolerance: 20,
  contiguous: true,
};

let opened = 0;
let id = '';
let watch: ReturnType<typeof watchMask>;
let stop = () => {};
beforeEach(() => {
  asked = [];
  kept = [];
  vi.mocked(toast.add).mockClear();
  useHeldMasks.setState({}, true);
  id = `masks-${++opened}`;
  store().addPhotos([photo(id)], { open: false });
  store().setComputing(id, false);
  watch = watchMask(id, 'photo');
  // The screen sees each change of the photo, as the stage does.
  stop = usePhotoStore.subscribe((now, before) => {
    if (
      now.photos[id] !== before.photos[id] ||
      now.computing[id] !== before.computing[id]
    ) {
      watch.see(now.photos[id] ?? null);
    }
  });
});
afterEach(() => {
  stop();
  watch.close();
  vi.useRealTimers();
});

const held = () => useHeldMasks.getState()[`photo ${id}`];
const area = () => store().photos[id].area;
const undone = () => store().undoStack[id]?.length ?? 0;

/** An agent's edit of the selection. */
const select = (shape: AreaShape) =>
  store().edit(id, (now) => selectArea(now, shape));

describe('the mask of what is selected', () => {
  it('is drawn at once for outlines, while the photo is calculated too', async () => {
    store().setComputing(id, true);
    select(BOX);
    expect(asked.map(({ how }) => how)).toEqual(['outline']);
    await asked[0].answer();
    expect(held()?.area).toBe(area());
    // What it looks at not at all changes nothing.
    store().insertStep(id, 'layer:blur', 0);
    expect(asked).toHaveLength(1);
  });

  it('waits for the photo when it looks at it, and is asked one at a time, the newest last', async () => {
    const step = store().insertStep(id, 'layer:adjust', 0) as string;
    store().setComputing(id, true);
    select(COLOR);
    expect(asked).toEqual([]);
    store().setComputing(id, false);
    expect(asked.map(({ how }) => how)).toEqual(['photo']);
    // Ten changes of what it looks at while a model works on the first.
    for (let i = 1; i <= 10; i++) {
      store().setComputing(id, true);
      store().editStepProp(id, step, 'layer.exposure', i);
      store().setComputing(id, false);
    }
    expect(asked).toHaveLength(1);
    await asked[0].answer();
    // The answer is of a picture gone: not shown, and one asked anew.
    expect(held()).toBeUndefined();
    expect(asked).toHaveLength(2);
    await asked[1].answer();
    expect(held()?.area).toBe(area());
    expect(asked).toHaveLength(2);
    expect(kept).toHaveLength(1);
  });

  it('is not asked while a value is dragged, nor for a selection gone meanwhile', async () => {
    store().insertStep(id, 'layer:adjust', 0);
    useTools.setState({ dragging: true });
    select(COLOR);
    expect(asked).toEqual([]);
    store().undo(id);
    useTools.setState({ dragging: false });
    watch.see(store().photos[id]);
    expect(asked).toEqual([]);
  });

  it('is the same one when Undo brings the selection back as it was', async () => {
    select(BOX);
    await asked[0].answer();
    store().edit(id, (now) => ({
      label: 'Move',
      steps: now.steps,
      selection: now.selection,
      layout: { ppi: 300 },
      result: undefined,
    }));
    store().undo(id);
    expect(held()?.area).toBe(area());
    expect(asked).toHaveLength(1);
  });

  it('goes at once when nothing is selected', async () => {
    select(BOX);
    await asked[0].answer();
    store().undo(id);
    expect(held()).toBeUndefined();
  });
});

describe('a selection made by hand', () => {
  it('that holds no pixel is let go and said once, one undo with what was drawn', async () => {
    select(BOX);
    await asked[0].answer();
    selectByHand(id, BOX, 'subtract');
    expect(undone()).toBe(2);
    await asked[1].answer(null);
    expect(area()).toBeUndefined();
    expect(undone()).toBe(2);
    expect(toast.add).toHaveBeenCalledTimes(1);
    store().undo(id);
    expect(area()?.parts).toHaveLength(1);
  });

  it('leaves no undo where there was none selected before it', async () => {
    selectByHand(
      id,
      { kind: 'rect', rect: { x: 2, y: 0, width: 1, height: 1 } },
      'replace',
    );
    await asked[0].answer(null);
    expect(area()).toBeUndefined();
    expect(undone()).toBe(0);
  });

  it('is left as it is when something else was done before the answer', async () => {
    selectByHand(id, BOX, 'replace');
    invertByHand(id);
    const now = area();
    await asked[0].answer(null);
    expect(area()).toBe(now);
    expect(toast.add).not.toHaveBeenCalled();
    await asked[1].answer();
    expect(area()).toBe(now);
  });

  it('empty by an agent, it stays', async () => {
    select(BOX);
    store().edit(id, invertArea);
    await asked[0].answer(null);
    await asked[1]?.answer(null);
    expect(area()?.invert).toBe(true);
  });

  it('pushed by the arrows is one undo, its mask drawn once it rests', async () => {
    select(BOX);
    await asked[0].answer();
    for (let i = 0; i < 20; i++) pushSelection(id, { x: 1, y: 0 });
    expect(undone()).toBe(2);
    const [{ shape }] = area()?.parts ?? [];
    if (shape.kind !== 'rect') throw new Error(shape.kind);
    expect(shape.rect.x).toBeCloseTo(0.12, 12);
    expect(asked).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(asked).toHaveLength(2);
    // A press meanwhile goes by where it was, and how far it came.
    expect(selectionHolds(id, { x: 315, y: 200 })).toBe(true);
    expect(selectionHolds(id, { x: 115, y: 200 })).toBe(false);
  });

  it('dragged is an undo of its own, however soon after another', async () => {
    select(BOX);
    pushSelection(id, { x: 5, y: 0 }, { alone: true });
    pushSelection(id, { x: 5, y: 0 }, { alone: true });
    expect(undone()).toBe(3);
    pushSelection(id, { x: 1, y: 0 });
    pushSelection(id, { x: 1, y: 0 });
    expect(undone()).toBe(4);
  });

  it('of all of the photo is one undo, however often it is asked for', () => {
    expect(selectEverything(id)).toBe(true);
    expect(selectEverything(id)).toBe(false);
    expect(undone()).toBe(1);
    // All but it, and part of it, are not all of it.
    invertByHand(id);
    expect(selectEverything(id)).toBe(true);
    select(BOX);
    expect(selectEverything(id)).toBe(true);
    expect(undone()).toBe(5);
  });

  it('that looks at the photo is asked of its mask, once it is there', async () => {
    select(COLOR);
    const [inside, outside] = [
      selectionHolds(id, { x: 100, y: 0 }),
      selectionHolds(id, { x: 600, y: 0 }),
    ];
    expect(inside).toBeInstanceOf(Promise);
    await asked[0].answer();
    expect(await inside).toBe(true);
    expect(await outside).toBe(false);
  });
});
