import { clearArea, insertStep, selectArea } from '@photo/doc';
import type { Rect } from '@photo/engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

/** The photos calculated, in order. */
const calculated: string[] = [];
vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: (photoId: string) => calculated.push(photoId),
}));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: { asset: () => {} },
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');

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

let opened = 0;
let id = '';
beforeEach(() => {
  id = `area-${++opened}`;
  store().addPhotos([photo(id)], { open: false });
  calculated.length = 0;
});

const select = (rect: Rect, key?: string) =>
  store().edit(id, (now) => {
    const edit = selectArea(now, { kind: 'rect', rect });
    return edit && { ...edit, ...(key ? { key, mergeAnyTime: true } : {}) };
  });
const LEFT = { x: 0, y: 0, width: 0.5, height: 1 };
const RIGHT = { x: 0.5, y: 0, width: 0.5, height: 1 };

const undone = () => store().undoStack[id]?.length ?? 0;

describe('a selection in the history', () => {
  it('goes back and forth without the photo being calculated again', () => {
    select(LEFT);
    select(RIGHT);
    store().undo(id);
    expect(store().photos[id].area?.parts[0].shape).toMatchObject({
      rect: LEFT,
    });
    store().undo(id);
    expect(store().photos[id].area).toBeUndefined();
    store().redo(id);
    store().redo(id);
    expect(store().photos[id].area?.parts[0].shape).toMatchObject({
      rect: RIGHT,
    });
    expect(calculated).toEqual([]);
    // A layer's edit is another picture, there and back.
    store().edit(id, (now, others) =>
      insertStep(now, { toolId: 'layer:blur', index: 0, others }),
    );
    store().undo(id);
    store().redo(id);
    expect(calculated).toEqual([id, id, id]);
  });

  it('that came to nothing is one undo with what cleared it', () => {
    select(LEFT);
    select(RIGHT, 'drawn-1');
    store().edit(id, (now) => {
      const edit = clearArea(now);
      return edit && { ...edit, key: 'drawn-1', mergeAnyTime: true };
    });
    expect(undone()).toBe(2);
    store().undo(id);
    expect(store().photos[id].area?.parts[0].shape).toMatchObject({
      rect: LEFT,
    });
  });

  it('goes without a trace where there was none before it', () => {
    select(LEFT, 'drawn-2');
    store().forgetEdit(id, 'drawn-2');
    expect(store().photos[id].area).toBeUndefined();
    expect(undone()).toBe(0);
    expect(store().redoStack[id] ?? []).toEqual([]);
  });
});
