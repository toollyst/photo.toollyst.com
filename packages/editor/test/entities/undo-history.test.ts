import { editStepProp, insertStep } from '@photo/doc';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { share } from '../../src/entities/photo/lib/share';

vi.mock('../../src/entities/photo/model/pipeline', () => ({
  cancelPipeline: () => {},
  flushPipeline: () => {},
  schedulePipeline: () => {},
}));

const { usePhotoStore } = await import('../../src/entities/photo/model/store');

const store = () => usePhotoStore.getState();

// Edits far apart in time never merge into one undo step.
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

/** A stroke of 200 points, as a hand draws one. */
const stroke = (seed: number) => ({
  erase: false,
  size: 2,
  points: Array.from({ length: 400 }, (_, i) =>
    Number(((Math.sin(seed + i) + 1) / 2).toFixed(4)),
  ),
});

/**
 * Bytes a value holds that no other part holds: each object, array and
 * typed array once however often it is reached, with its own numbers and
 * strings. A string is counted again in each object that holds it, so
 * this errs on the heavy side.
 */
function retained(roots: unknown[]): number {
  const seen = new Set<object>();
  let bytes = 0;
  const walk = (value: unknown) => {
    if (typeof value === 'string') bytes += value.length;
    else if (typeof value === 'number' || typeof value === 'boolean')
      bytes += 8;
    if (typeof value !== 'object' || value === null || seen.has(value)) return;
    seen.add(value);
    if (ArrayBuffer.isView(value)) {
      bytes += value.byteLength;
      return;
    }
    // A header and a slot for each entry.
    const entries = Object.entries(value);
    bytes += 16 + entries.length * 8;
    for (const [key, item] of entries) {
      if (!Array.isArray(value)) bytes += key.length;
      walk(item);
    }
  };
  for (const root of roots) walk(root);
  return bytes;
}

/** A heavy design: eight shapes and words, a LUT and a paint layer of 20 strokes. */
function heavyDesign(id: string) {
  store().addPhotos([photo(id)]);
  const add = (toolId: string) =>
    store().edit(id, (doc, others) =>
      insertStep(doc, { toolId, index: doc.steps.length, others }),
    ) as string;
  const shapes = Array.from({ length: 4 }, () => add('layer:shape'));
  const words = Array.from({ length: 4 }, () => add('layer:text'));
  const lut = add('layer:lut');
  const paint = add('layer:paint');
  // A LUT's table is an asset the step names (RT-97).
  store().edit(id, (doc) =>
    editStepProp(doc, lut, 'layer.lut', { name: 'Swap', asset: 'lut-swap' }),
  );
  store().edit(id, (doc) =>
    editStepProp(
      doc,
      paint,
      'layer.strokes',
      Array.from({ length: 20 }, (_, i) => stroke(i)),
    ),
  );
  return { shapes, words, lut, paint };
}

describe('undo history', () => {
  // Each edit of a heavy document takes milliseconds: 1000 take seconds.
  it('keeps 1000 undo steps of a heavy design in a few MB, as one copy of each change', {
    timeout: 120_000,
  }, () => {
    const { shapes, words, paint } = heavyDesign('heavy');
    const document = store().photos.heavy;
    if (!document) throw new Error('no photo');
    const strokes = document.steps.find((s) => s.id === paint)?.values.strokes;
    expect(strokes).toHaveLength(20);
    expect(document.steps.length).toBeGreaterThanOrEqual(10);
    const one = retained([document.steps]);
    const making = store().undoStack.heavy?.length ?? 0;

    // 1000 edits of every kind a design gets: values on any layer, a new
    // stroke (the oldest going, so the strokes move along).
    for (let i = 0; i < 1000; i++) {
      store().edit('heavy', (doc) => {
        if (i % 10 === 9) {
          const step = doc.steps.find((s) => s.id === paint);
          const drawn = (step?.values.strokes ?? []) as unknown[];
          return editStepProp(doc, paint, 'layer.strokes', [
            ...drawn.slice(1),
            stroke(1000 + i),
          ]);
        }
        const layers = [...shapes, ...words];
        return editStepProp(
          doc,
          layers[i % layers.length] as string,
          'layer.opacity',
          50 + (i % 50),
          { separate: true },
        );
      });
    }
    const history = store().undoStack.heavy ?? [];
    expect(history).toHaveLength(making + 1000);

    const kept = retained([history]);
    // The document is about 0.18 MB. Copied whole, as the history kept it
    // before, its 1000 steps would be 2000 copies (`before` and `after` of
    // each): about 360 MB, and 1400 MB with 100 strokes. Shared, they hold
    // the document once and each change once: about 4.3 MB, most of it the
    // values of the layer each edit changed. 8 MB leaves room for that and
    // stays far under one full copy per step.
    expect(one).toBeGreaterThan(150_000);
    expect(kept).toBeLessThan(8_000_000);
    expect(kept).toBeLessThan(one * 50);
  });

  it('undoes and redoes all 1000 steps to the same documents', {
    timeout: 120_000,
  }, () => {
    const start = structuredClone(store().photos.heavy?.steps);
    const history = store().undoStack.heavy ?? [];
    const first = structuredClone(history.at(-1000)?.before.steps);
    for (let i = 0; i < 1000; i++) store().undo('heavy');
    expect(store().undoStack.heavy).toHaveLength(history.length - 1000);
    expect(store().photos.heavy?.steps).toEqual(first);
    for (let i = 0; i < 1000; i++) store().redo('heavy');
    expect(store().photos.heavy?.steps).toEqual(start);
  });

  it('never lets a change to the photo reach the history', () => {
    const history = store().undoStack.heavy ?? [];
    const last = history.at(-1);
    const live = store().photos.heavy?.steps[0];
    if (!last || !live) throw new Error('no history');
    expect(last.after.steps[0]).not.toBe(live);
    (live.values as Record<string, unknown>).opacity = -1;
    expect(last.after.steps[0]?.values.opacity).not.toBe(-1);
  });
});

describe('share', () => {
  it('copies what is new and reuses what is equal', () => {
    const before = { a: { b: [1, 2] }, c: 'x' };
    const next = { a: { b: [1, 2] }, c: 'y' };
    const copy = share(next, before);
    expect(copy).toEqual(next);
    expect(copy).not.toBe(next);
    expect(copy.a).toBe(before.a);
    expect(share({ ...before }, before)).toBe(before);
  });

  it('matches items by id, so one put in front leaves the rest shared', () => {
    const before = [
      { id: 'a', v: [1] },
      { id: 'b', v: [2] },
    ];
    const copy = share(
      [{ id: 'n', v: [0] }, ...structuredClone(before)],
      before,
    );
    expect(copy[1]).toBe(before[0]);
    expect(copy[2]).toBe(before[1]);
  });

  it('copies what is not plain data as structuredClone does', () => {
    const bytes = new Uint8Array([1, 2, 3]);
    expect(share(bytes, undefined)).not.toBe(bytes);
    expect(share(bytes, new Uint8Array([1, 2, 3]))).toEqual(bytes);
    const same = new Uint8Array([1, 2, 3]);
    expect(share(new Uint8Array([1, 2, 3]), same)).toBe(same);
    expect(share({ a: undefined }, {})).toEqual({ a: undefined });
  });
});
