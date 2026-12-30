import {
  insertStep,
  type KeptPicture,
  type Step,
  selectArea,
} from '@photo/doc';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { editedSinceOpen } = await import(
  '../../src/entities/photo/model/opened'
);
const { piecesToDraw } = await import('@photo/doc');

/*
 * What a selection came to is put with it as it rests: part of the edit
 * that was made, never an undo of its own (`keep`).
 */

const store = () => usePhotoStore.getState();
let clock = 1_000_000;
const now = vi.spyOn(Date, 'now').mockImplementation(() => (clock += 5_000));
afterAll(() => now.mockRestore());

const photo = (id: string) => ({
  id,
  name: `${id}.png`,
  source: {
    blob: new Blob(),
    url: '',
    thumbUrl: '',
    thumbBlob: new Blob(),
    width: 4000,
    height: 3000,
    type: 'image/png',
    size: 0,
  },
  steps: [],
  groups: {},
  selection: { kind: 'output' as const },
  createdAt: 0,
  updatedAt: 0,
});

const pick = (id: string, kind: 'sky' | 'subject') =>
  store().edit(id, (doc) => selectArea(doc, { kind }));

/** Keeps a picture of all that is selected. */
function keepAll(id: string, asset: string) {
  const drawn: KeptPicture[] = piecesToDraw(store().photos[id]).map(
    ({ name }) => ({ of: name, shape: { kind: 'pixels', asset } }),
  );
  store().keep(id, ({ steps, selection, drawn: before = [] }) => ({
    label: '',
    steps,
    selection,
    drawn: [...drawn, ...before],
    result: undefined,
  }));
}
const assetsOf = (id: string) =>
  (store().photos[id].drawn ?? []).map(({ shape }) =>
    shape.kind === 'pixels' ? shape.asset : shape.kind,
  );

describe('what a selection came to', () => {
  it('is part of the edit that made it: no undo, there again by Undo and Redo', () => {
    store().addPhotos([photo('a')]);
    pick('a', 'sky');
    keepAll('a', 'sky-1');
    expect(store().undoStack.a).toHaveLength(1);
    expect(assetsOf('a')).toEqual(['sky-1']);

    pick('a', 'subject');
    expect(assetsOf('a')).toEqual([]);
    keepAll('a', 'subject-1');
    expect(store().undoStack.a).toHaveLength(2);
    store().undo('a');
    expect(assetsOf('a')).toEqual(['sky-1']);
    store().redo('a');
    expect(assetsOf('a')).toEqual(['subject-1']);
    store().undo('a');
    store().undo('a');
    expect(assetsOf('a')).toEqual([]);
  });

  it('leaves what was undone to be done again, and is there on the way back', () => {
    store().addPhotos([photo('b')]);
    pick('b', 'sky');
    store().edit('b', (doc, others) =>
      insertStep(doc, { toolId: 'layer:adjust', index: 0, others }),
    );
    store().undo('b');
    keepAll('b', 'sky-1');
    expect(store().redoStack.b).toHaveLength(1);
    store().redo('b');
    // The same selection, of the same photo: still what it is.
    expect(assetsOf('b')).toEqual(['sky-1']);
    expect(store().photos.b.steps).toHaveLength(1);
    store().undo('b');
    expect(assetsOf('b')).toEqual(['sky-1']);
  });

  it('stays as a layer it looked at is finished or changed, and goes as it is asked for again', () => {
    store().addPhotos([photo('d')]);
    const id = store().edit('d', (doc, others) =>
      insertStep(doc, { toolId: 'layer:adjust', index: 0, others }),
    ) as string;
    pick('d', 'sky');
    keepAll('d', 'sky-1');
    const set = (exposure: number) => (doc: { steps: Step[] }) =>
      doc.steps.map((step) =>
        step.id === id
          ? { ...step, values: { ...step.values, exposure } }
          : step,
      );
    store().keep('d', (doc) => ({
      label: '',
      steps: set(5)(doc),
      selection: doc.selection,
      result: undefined,
    }));
    expect(assetsOf('d')).toEqual(['sky-1']);
    store().edit('d', (doc) => ({
      label: 'Exposure',
      steps: set(9)(doc),
      selection: doc.selection,
      result: undefined,
    }));
    expect(assetsOf('d')).toEqual(['sky-1']);
    pick('d', 'sky');
    expect(assetsOf('d')).toEqual([]);
    // As it was, what it came to is that again.
    store().undo('d');
    expect(assetsOf('d')).toEqual(['sky-1']);
  });

  it('edits nothing: a photo that wasn’t edited isn’t, and it is another to whoever keeps it', () => {
    store().addPhotos([
      { ...photo('c'), area: selectArea(photo('c'), { kind: 'sky' })?.area },
    ] as never);
    const { updatedAt } = store().photos.c;
    expect(editedSinceOpen('c')).toBe(false);
    keepAll('c', 'sky-1');
    expect(assetsOf('c')).toEqual(['sky-1']);
    expect(editedSinceOpen('c')).toBe(false);
    expect(store().photos.c.updatedAt).toBe(updatedAt + 1);
    expect(store().undoStack.c ?? []).toHaveLength(0);
  });
});
