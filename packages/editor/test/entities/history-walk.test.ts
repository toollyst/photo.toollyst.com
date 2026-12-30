import {
  type Edit,
  editStepProps,
  insertStep,
  leftOn,
  openedLayers,
  setArtboards,
} from '@photo/doc';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

/* Walking a photo's history many edits at once, what is left as it is walked, and what opening a photo leaves of it. */

const drawn: string[] = [];
const let_go: string[] = [];
vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: (id: string) => drawn.push(id),
}));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: {
    asset: (id: string, blob: Blob | null) => {
      if (!blob) let_go.push(id);
    },
  },
}));

const { usePhotoStore, historyOf, photoAssets } = await import(
  '../../src/entities/photo/model/store'
);
const { inDrag } = await import('../../src/entities/photo/model/drag');
const { editedSinceOpen } = await import(
  '../../src/entities/photo/model/opened'
);

const store = () => usePhotoStore.getState();

// Edits far apart in time never merge into one undo step.
let clock = 1_000_000;
const now = vi.spyOn(Date, 'now').mockImplementation(() => (clock += 5_000));
afterAll(() => now.mockRestore());

const photo = (id: string): Photo => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 400,
    height: 300,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' },
  createdAt: 0,
  updatedAt: 0,
});

let opened = 0;
let id = '';
beforeEach(() => {
  id = `walk-${++opened}`;
  store().addPhotos([photo(id)], { open: false });
  drawn.length = 0;
});

const history = () => historyOf(store(), id);
const add = (toolId: string, values?: Record<string, unknown>) =>
  store().edit(id, (doc, others) =>
    insertStep(doc, { toolId, index: doc.steps.length, others, values }),
  ) as string;
/** Adds a fill layer and sets its opacity `times` times, one undo each. */
function opacities(times: number) {
  const step = add('layer:fill');
  for (let n = 1; n <= times; n++) {
    store().edit(
      id,
      (doc) =>
        editStepProps(doc, step, [
          ['layer.opacity', n % 97],
          ['layer.color', `#0000${(n % 97).toString().padStart(2, '0')}`],
        ]) as Edit,
    );
  }
  return step;
}
const documentOf = () => {
  const { steps, groups, selection } = store().photos[id];
  return structuredClone({ steps, groups, selection });
};

describe('going to an entry of the history', () => {
  it('is the document as many Undos would leave it, drawn once, and Undo and Redo go on from there', () => {
    opacities(140);
    const last = documentOf();
    const to = history().undo.at(-101);
    for (let n = 0; n < 100; n++) store().undo(id);
    const byUndo = documentOf();
    for (let n = 0; n < 100; n++) store().redo(id);
    expect(documentOf()).toEqual(last);
    drawn.length = 0;
    expect(store().goTo(id, to?.id ?? null)).toBe(true);
    expect(documentOf()).toEqual(byUndo);
    expect(drawn).toEqual([id]);
    expect(history().redo).toHaveLength(100);
    store().undo(id);
    store().redo(id);
    expect(documentOf()).toEqual(byUndo);
    store().redo(id);
    expect(documentOf()).not.toEqual(byUndo);
    const end = history().redo[0];
    store().goTo(id, end.id);
    expect(documentOf()).toEqual(last);
    expect(store().goTo(id, end.id)).toBe(false);
    // To the photo as it opened, and back.
    store().goTo(id, null);
    expect(store().photos[id].steps).toEqual([]);
    store().goTo(id, end.id);
    expect(documentOf()).toEqual(last);
  });

  it('loses nothing: forty edits left by a slip, undone and done another way, come back', () => {
    opacities(60);
    const last = documentOf();
    const at = history().undo.at(-41);
    store().goTo(id, at?.id ?? null);
    add('layer:shape');
    store().undo(id);
    add('layer:text');
    expect(history().redo).toEqual([]);
    const left = leftOn(history(), at?.id ?? null);
    expect(left.map(({ entries }) => entries.length)).toEqual([1, 40]);
    expect(store().bringBack(id, left[1].id)).toBe(true);
    expect(documentOf()).toEqual(last);
    expect(history().undo).toHaveLength(61);
    expect(
      leftOn(history(), at?.id ?? null).map(({ entries }) => entries[0].label),
    ).toEqual(['Add Text', 'Add Shape']);
    store().undo(id);
    store().redo(id);
    expect(documentOf()).toEqual(last);
  });

  it('keeps the pixels only what was left draws, until the photo closes', () => {
    add('layer:grain');
    add('layer:bitmap', { asset: 'baked' });
    store().undo(id);
    add('layer:shape');
    expect(history().left).toHaveLength(1);
    expect(photoAssets(store(), id).has('baked')).toBe(true);
    store().removePhoto(id);
    expect(store().leftStack[id]).toBeUndefined();
  });

  it('is as it was before a drag taken back: what could be redone, and what was left', () => {
    const step = opacities(5);
    store().undo(id);
    add('layer:shape');
    store().undo(id);
    const before = history();
    expect(before.redo).toHaveLength(1);
    expect(before.left).toHaveLength(1);
    const drag = store().startDrag(id);
    for (const value of [10, 20, 30]) {
      inDrag(drag, () =>
        store().editStepProp(id, step, 'layer.opacity', value),
      );
    }
    expect(history().redo).toEqual([]);
    expect(history().left).toHaveLength(2);
    store().takeBack(drag);
    expect(history()).toEqual(before);
    // One that came to nothing by its key, too.
    store().edit(id, (doc) => ({
      label: 'Found',
      key: 'found',
      steps: [...doc.steps].slice(1),
      selection: doc.selection,
      result: undefined,
    }));
    store().forgetEdit(id, 'found');
    expect(history()).toEqual(before);
  });
});

describe('opening a photo with what its file came with', () => {
  it('is no edit: no undo, nothing edited, and its layers are those it opened with', () => {
    const shape = store().openWith(id, (doc, others) =>
      insertStep(doc, { toolId: 'layer:shape', index: 0, others }),
    );
    expect(shape).toBeTruthy();
    expect(history().undo).toEqual([]);
    expect(editedSinceOpen(id)).toBe(false);
    expect(drawn).toEqual([id]);
    const { snapshots = [], steps } = store().photos[id];
    expect(openedLayers(snapshots)?.steps).toEqual(steps);
    add('layer:grain');
    expect(editedSinceOpen(id)).toBe(true);
    store().undo(id);
    expect(store().photos[id].steps).toEqual(steps);
    expect(store().undo(id)).toBeNull();
  });

  it('keeps no layers of a new canvas’s pages, which are no layers', () => {
    store().openWith(id, (doc) =>
      setArtboards(doc, [
        { name: 'One', x: 0, y: 0, width: 200, height: 300 },
        { name: 'Two', x: 200, y: 0, width: 200, height: 300 },
      ]),
    );
    expect(store().photos[id].steps.length).toBeGreaterThan(0);
    expect(store().photos[id].snapshots).toBeUndefined();
    expect(history().undo).toEqual([]);
  });
});

/** Everything of it, never to be changed in place: doing so throws. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(frozen);
  }
  return value;
}

it('leaves every step it doesn’t change the photo’s own, and the history as it was', () => {
  add('layer:adjust', { exposure: 10 });
  add('layer:text', { text: 'Hello' });
  add('layer:shape');
  const { undo } = history();
  const was = undo.map(({ after }) => JSON.stringify(after));
  for (const { before, after } of undo) frozen([before, after]);
  const { steps } = store().photos[id];
  store().goTo(id, undo[1].id);
  const at = store().photos[id];
  // What was worked out of a step is known of it still: it is the same one.
  expect(at.steps).toHaveLength(steps.length - 1);
  expect(at.steps.every((step) => steps.includes(step))).toBe(true);
  expect(at.steps.some((step, i) => step === undo[1].after.steps[i])).toBe(
    false,
  );
  add('layer:vignette');
  store().edit(id, (doc) =>
    editStepProps(doc, at.steps[0].id, [['layer.exposure', 40]]),
  );
  store().undo(id);
  store().undo(id);
  store().redo(id);
  store().goTo(id, null);
  expect(undo.map(({ after }) => JSON.stringify(after))).toEqual(was);
});

describe('a history of a photo with thousands of layers', () => {
  it('is looked through a few layers at a time: the window has its turns', async () => {
    const { historyAssets } = await import(
      '../../src/entities/photo/model/past'
    );
    const steps = Array.from({ length: 1000 }, (_, i) => ({
      id: `s${i}`,
      toolId: 'layer:shape',
      enabled: true,
      values: {},
    }));
    const document = { steps, groups: {}, selection: null };
    const entry = {
      id: 'e',
      label: 'x',
      at: 0,
      before: document,
      after: document,
    };
    const turns = () => {
      const work = historyAssets({
        undo: [entry],
        redo: [],
        left: [],
      } as never);
      let count = 0;
      while (!work.next().done) count += 1;
      return count;
    };
    expect(turns()).toBeGreaterThanOrEqual(100);
    // Known by then: nothing to wait for.
    expect(turns()).toBe(0);
  });
});
