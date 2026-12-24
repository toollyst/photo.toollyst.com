import { clearArea, selectArea } from '@photo/doc';
import { LassoIcon } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Photo } from '../../src/entities/photo/model/types';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));
vi.mock('@photo/engine', async (actual) => ({
  ...(await actual<typeof import('@photo/engine')>()),
  renderEngine: { asset: () => {} },
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');
const { redoHere, undoHere } = await import(
  '../../src/features/undo-redo/lib/use-undo-redo-shortcuts'
);
const {
  addPiece,
  dropPieces,
  finishPieces,
  heldTool,
  keepBack,
  registerTools,
  SELECT,
  takeTool,
  useTools,
} = await import('../../src/shared/tools');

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
let closed = 0;
let id = '';

const lasso = (points: readonly unknown[]) => ({
  kind: 'lasso' as const,
  path: [{ closed: true, points: points as { x: number; y: number }[] }],
});
const at = (n: number) => ({ x: 0.1 * n, y: n % 2 ? 0.2 : 0.8 });

beforeEach(() => {
  id = `back-${++opened}`;
  store().addPhotos([photo(id)], { open: false });
  registerTools([
    {
      kind: 'held',
      id: SELECT,
      name: 'Select',
      group: 'select',
      icon: LassoIcon,
      keys: [],
      on: 'selected',
    },
    {
      kind: 'held',
      id: 'polygon',
      name: 'Polygon',
      group: 'area',
      icon: LassoIcon,
      keys: [],
      on: 'photo',
      keeps: true,
      ready: (_, pieces) => pieces.length > 2,
      finish: (photoId, pieces) => {
        const key = `closed-${++closed}`;
        store().edit(photoId, (now) => {
          const edit = selectArea(now, lasso(pieces));
          return edit && { ...edit, key };
        });
        keepBack(photoId, { tool: 'polygon', pieces, key });
      },
    },
  ]);
  takeTool(id, 'polygon');
});
afterEach(() => registerTools([]));

const pieces = () => useTools.getState().hands[id]?.pieces ?? [];
const area = () => store().photos[id].area;
const draw = (count: number) => {
  for (let i = 1; i <= count; i++) addPiece(id, at(i));
};
/** Some other edit, of the selection too: one undo. */
const other = () =>
  store().edit(id, (now) =>
    selectArea(now, {
      kind: 'rect',
      rect: { x: 0, y: 0, width: 0.1 * ++closed, height: 1 },
    }),
  );

describe('Undo right after an outline is closed', () => {
  it('brings back the selection before, the tool and its points, however it was closed', () => {
    other();
    const before = area();
    for (const close of [
      () => finishPieces(id),
      // Another tool's key hit by mistake.
      () => takeTool(id, SELECT),
    ]) {
      draw(4);
      close();
      expect(area()?.parts[0].shape.kind).toBe('lasso');
      expect(pieces()).toEqual([]);
      undoHere(id);
      expect(area()).toEqual(before);
      expect(heldTool(id)).toBe('polygon');
      expect(pieces()).toHaveLength(4);
      // One point now, not all of them.
      undoHere(id);
      expect(pieces()).toHaveLength(3);
      dropPieces(id);
    }
  });

  it('is the photo’s own once another edit came', () => {
    draw(3);
    finishPieces(id);
    other();
    undoHere(id);
    undoHere(id);
    expect(area()).toBeUndefined();
    expect(pieces()).toEqual([]);
  });

  it('after which Redo closes it again, and Undo gives it back again', () => {
    draw(3);
    finishPieces(id);
    undoHere(id);
    redoHere(id);
    expect(area()?.parts[0].shape.kind).toBe('lasso');
    expect(pieces()).toEqual([]);
    undoHere(id);
    expect(area()).toBeUndefined();
    expect(pieces()).toHaveLength(3);
    // Points put since are new work: Redo leaves them.
    addPiece(id, at(4));
    redoHere(id);
    expect(pieces()).toHaveLength(4);
  });

  it('gives the points back once: dropped again, the next Undo is the edit before', () => {
    other();
    draw(40);
    finishPieces(id);
    undoHere(id);
    expect(pieces()).toHaveLength(40);
    dropPieces(id);
    undoHere(id);
    expect(area()).toBeUndefined();
    expect(pieces()).toEqual([]);
    // Redone twice, the closed selection's undo is an ordinary one.
    redoHere(id);
    redoHere(id);
    expect(area()?.parts[0].shape.kind).toBe('lasso');
    undoHere(id);
    expect(area()?.parts[0].shape.kind).toBe('rect');
    expect(pieces()).toEqual([]);
  });

  it('gives back points dropped, and those put after them too', () => {
    other();
    const before = area();
    draw(2);
    dropPieces(id);
    undoHere(id);
    // The photo is as it was: only the hand has its points again.
    expect(area()).toEqual(before);
    expect(pieces()).toHaveLength(2);
    addPiece(id, at(3));
    dropPieces(id);
    undoHere(id);
    expect(pieces()).toHaveLength(3);
    dropPieces(id);
    undoHere(id);
    expect(area()).toBeUndefined();
  });

  it('gives nothing back once the photo was edited after a drop', () => {
    draw(2);
    dropPieces(id);
    other();
    store().edit(id, clearArea);
    undoHere(id);
    expect(area()?.parts[0].shape.kind).toBe('rect');
    expect(pieces()).toEqual([]);
  });
});
