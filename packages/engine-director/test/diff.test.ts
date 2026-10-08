import { describe, expect, it } from 'vitest';

import {
  diffDocuments,
  type Edit,
  groupIntoBoard,
  insertStep,
  moveStep,
  type PhotoDocument,
  removeStep,
  settle,
  toggleStep,
  updateStepValues,
} from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const after = <R>(photo: PhotoDocument, edit: Edit<R> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
};

/** A tool on top by itself (nothing selected, so not joined to the one below). */
const add = (photo: PhotoDocument, toolId: string) => {
  const top = { ...photo, selection: { kind: 'output' } as const };
  return after(
    top,
    insertStep(top, { toolId, index: photo.steps.length, others: [] }),
  );
};

const ids = (steps: { id: string }[]) => steps.map((step) => step.id);

describe('diffDocuments', () => {
  const three = add(
    add(add(EMPTY, 'adjust-colors'), 'blur-image'),
    'sharpen-image',
  );
  const [a, b, c] = three.steps;

  it('says what was added and nothing else', () => {
    const more = add(three, 'invert-colors');
    expect(diffDocuments(three, more)).toMatchObject({
      added: [{ toolId: 'invert-colors' }],
      edited: [],
      removed: [],
      moved: [],
      addedGroups: [],
    });
    expect(diffDocuments(three, three)).toMatchObject({
      added: [],
      edited: [],
      removed: [],
      moved: [],
    });
  });

  it('names the fields that changed, and hiding', () => {
    const set = after(
      three,
      updateStepValues(three, a.id, { ...a.values, brightness: 30 }),
    );
    const hidden = after(set, toggleStep(set, 1));
    const diff = diffDocuments(three, hidden);
    expect(diff.edited).toEqual([
      expect.objectContaining({
        step: expect.objectContaining({ id: a.id }),
        fields: ['brightness'],
      }),
      expect.objectContaining({
        step: expect.objectContaining({ id: b.id }),
        fields: [],
        hidden: true,
      }),
    ]);
  });

  it('calls only the step that went past the others moved', () => {
    const moved = after(three, moveStep(three, 0, 2));
    expect(ids(moved.steps)).toEqual([b.id, c.id, a.id]);
    expect(ids(diffDocuments(three, moved).moved)).toEqual([a.id]);
  });

  it('says what was removed, and a new layer with what went on it', () => {
    const removed = after(three, removeStep(three, 2));
    expect(ids(diffDocuments(three, removed).removed)).toEqual([c.id]);
    const grouped = after(three, groupIntoBoard(three, [a.id, b.id], 'Look'));
    const diff = diffDocuments(three, grouped);
    expect(diff.addedGroups).toMatchObject([{ name: 'Look', board: true }]);
    expect(diff.added).toMatchObject([{ toolId: 'layer:board' }]);
    expect(diff.edited.map((each) => each.regrouped)).toEqual([true, true]);
  });
});
