import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  BOARD_TOOL,
  copySteps,
  duplicate,
  type Edit,
  editStepProp,
  groupIntoBoard,
  insertStep,
  jobsOf,
  moveStep,
  type PhotoDocument,
  removeGroup,
  removeStep,
  removeTools,
  sameSteps,
  setToolProp,
  settle,
  toggleGroup,
  ungroup,
  updateStepValues,
} from '../src';
import { EMPTY, tools } from './fixtures';

/** Nothing below may change the document it is given. */
function frozen<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const inner of Object.values(value)) frozen(inner);
    Object.freeze(value);
  }
  return value;
}

/** The document after an edit, as the store would keep it. */
function after<R>(photo: PhotoDocument, edit: Edit<R> | null): PhotoDocument {
  if (!edit) throw new Error('nothing to do');
  return frozen(settle(photo, edit));
}

const add = (photo: PhotoDocument, toolId: string, index?: number) =>
  after(
    photo,
    insertStep(photo, {
      toolId,
      index: index ?? photo.steps.length,
      others: [],
    }),
  );

const nameOf = (toolId: string) => getTool(toolId)?.name ?? '';

describe('insertStep', () => {
  it('adds the tool where asked, selects it and tells its id', () => {
    const one = add(frozen(EMPTY), 'layer:adjust');
    const edit = insertStep(one, {
      toolId: 'layer:blur',
      index: 0,
      others: [],
    });
    const two = after(one, edit);
    expect(tools(two)).toEqual(['layer:blur', 'layer:adjust']);
    expect(edit?.label).toBe(`Add ${nameOf('layer:blur')}`);
    expect(two.selection).toEqual({ kind: 'step', stepId: edit?.result });
    expect(two.steps[0].id).toBe(edit?.result);
  });

  it('does nothing for a tool it does not know', () => {
    expect(
      insertStep(EMPTY, { toolId: 'no-such-tool', index: 0, others: [] }),
    ).toBeNull();
  });

  it('keeps canvas steps first and export steps last, wherever they go in', () => {
    let photo = add(frozen(EMPTY), 'layer:encode');
    photo = add(photo, 'layer:adjust');
    photo = add(photo, 'layer:resize');
    expect(tools(photo)).toEqual([
      'layer:resize',
      'layer:adjust',
      'layer:encode',
    ]);
  });

  it('puts a second tool on the selected lone tool: one layer of tools', () => {
    const one = add(frozen(EMPTY), 'layer:adjust');
    const two = add(one, 'layer:sharpen', 1);
    const [layer] = Object.values(two.groups);
    expect(layer).toMatchObject({
      name: nameOf('layer:adjust'),
      board: true,
      adjusts: true,
    });
    expect(tools(two)).toEqual([BOARD_TOOL, 'layer:adjust', 'layer:sharpen']);
    expect(two.steps.every((step) => step.groupId === layer.id)).toBe(true);
  });

  it('fills a tool that combines photos with the other open photos', () => {
    const photo = after(
      EMPTY,
      insertStep(EMPTY, {
        toolId: 'layer:collage',
        index: 0,
        others: ['a', 'b'],
      }),
    );
    const picked = Object.values(photo.steps[0].values).find(
      (value) => Array.isArray(value) && value.includes('a'),
    );
    expect(picked).toEqual(['a', 'b']);
  });
});

describe('layers', () => {
  it('adds an empty layer, then groups steps onto one and back', () => {
    const blank = after(
      EMPTY,
      addBoard(EMPTY, { name: 'Layer 1', others: [] }),
    );
    expect(tools(blank)).toEqual([BOARD_TOOL]);

    // Text comes on a layer of its own.
    const added = addBoard(EMPTY, {
      name: 'Layer 1',
      contents: [{ toolId: 'layer:text' }],
      others: [],
    });
    let photo = after(EMPTY, added);
    const [board] = Object.values(photo.groups);
    expect(photo.selection).toEqual({ kind: 'step', stepId: added?.result });
    expect(photo.steps[1].id).toBe(added?.result);
    const before = photo;
    // Out of its layer, onto a new one, and out again.
    photo = after(photo, ungroup(photo, board.id));
    expect(photo.groups).toEqual({});
    expect(tools(photo)).toEqual(['layer:text']);
    photo = after(photo, groupIntoBoard(photo, [photo.steps[0].id], 'Layer 1'));
    expect(tools(photo)).toEqual(tools(before));
    expect(Object.values(photo.groups)[0]).toMatchObject({ board: true });
  });

  it('adds a layer with its own values: a ready-made one’s style', () => {
    const photo = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Sticker',
        values: { opacity: 80, styleStroke: true, styleStrokeWidth: 2 },
        contents: [{ toolId: 'layer:text' }],
        others: [],
      }),
    );
    expect(tools(photo)).toEqual([BOARD_TOOL, 'layer:text']);
    expect(photo.steps[0].values).toMatchObject({
      opacity: 80,
      styleStroke: true,
      styleStrokeWidth: 2,
    });
  });

  it('duplicates a group with new ids and "copy" in its name', () => {
    const photo = after(
      frozen(EMPTY),
      addBoard(EMPTY, {
        name: 'Grain',
        contents: [{ toolId: 'layer:grain' }],
        others: [],
      }),
    );
    const [group] = Object.values(photo.groups);
    const twice = after(
      photo,
      duplicate(photo, { kind: 'group', groupId: group.id }),
    );
    expect(twice.steps).toHaveLength(photo.steps.length * 2);
    expect(new Set(twice.steps.map((step) => step.id)).size).toBe(
      twice.steps.length,
    );
    expect(
      Object.values(twice.groups)
        .map((g) => g.name)
        .sort(),
    ).toEqual(['Grain', 'Grain copy']);
  });

  it('removes a group with its steps; an empty group never stays', () => {
    const photo = after(
      frozen(EMPTY),
      addBoard(EMPTY, {
        name: 'Grain',
        contents: [{ toolId: 'layer:grain' }],
        others: [],
      }),
    );
    const [group] = Object.values(photo.groups);
    const none = after(photo, removeGroup(photo, group.id));
    expect(none).toEqual({ ...EMPTY });
  });
});

describe('steps', () => {
  it('removing the selected step selects the one before it', () => {
    let photo = add(frozen(EMPTY), 'layer:blur');
    photo = after(
      photo,
      insertStep(photo, { toolId: 'layer:vignette', index: 0, others: [] }),
    );
    // [vignette (selected), blur]
    photo = after(photo, removeStep(photo, 0));
    expect(photo.selection).toEqual({ kind: 'output' });
    expect(tools(photo)).toEqual(['layer:blur']);
  });

  it('removes every step of some tools in one edit, and the selection with them', () => {
    // Each on its own (with a tool selected, the next would join it).
    const apart = (doc: PhotoDocument) =>
      frozen({ ...doc, selection: { kind: 'output' } as const });
    let photo = add(apart(add(frozen(EMPTY), 'layer:blur')), 'layer:adjust');
    photo = add(apart(photo), 'layer:vignette');
    // [blur, adjust, vignette (selected)]
    const edit = removeTools(photo, ['layer:adjust', 'layer:vignette']);
    expect(edit?.label).toBe('Reset');
    photo = after(photo, edit);
    expect(tools(photo)).toEqual(['layer:blur']);
    expect(photo.selection).toEqual({ kind: 'source' });
    expect(removeTools(photo, ['layer:adjust'])).toBeNull();
  });

  it('moves a step, and not at all onto itself', () => {
    let photo = add(frozen(EMPTY), 'layer:blur');
    photo = after(
      photo,
      insertStep(photo, { toolId: 'layer:vignette', index: 0, others: [] }),
    );
    expect(moveStep(photo, 0, 0)).toBeNull();
    expect(tools(after(photo, moveStep(photo, 0, 1)))).toEqual([
      'layer:blur',
      'layer:vignette',
    ]);
  });

  it('marks slider edits live and merges them by step', () => {
    const photo = add(frozen(EMPTY), 'layer:blur');
    const { id, values } = photo.steps[0];
    const edit = updateStepValues(photo, id, { ...values });
    expect(edit).toMatchObject({ key: `values:${id}`, live: true });
    // The same values: the store sees no change and records nothing.
    expect(sameSteps(after(photo, edit), photo)).toBe(true);
    expect(
      editStepProp(photo, id, 'none.none', 1, { separate: true })?.key,
    ).toBeUndefined();
    expect(updateStepValues(photo, 'gone', {})).toBeNull();
  });

  it("copies another photo's steps afresh, without the ones that combine photos", () => {
    let from = add(frozen(EMPTY), 'layer:adjust');
    from = after(
      from,
      insertStep(from, { toolId: 'layer:collage', index: 0, others: ['x'] }),
    );
    const copy = after(EMPTY, copySteps(from, 'beach.jpg'));
    expect(tools(copy)).toEqual(['layer:adjust']);
    expect(copy.steps[0].id).not.toBe(
      from.steps.find((step) => step.toolId === 'layer:adjust')?.id,
    );
    expect(copySteps(from, 'beach.jpg').label).toBe(
      'Copy steps from beach.jpg',
    );
  });
});

describe('what the render worker gets', () => {
  it('bypasses the steps of a hidden layer', () => {
    let photo = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Bright',
        contents: [{ toolId: 'layer:adjust', values: { brightness: 40 } }],
        others: [],
      }),
    );
    const [group] = Object.values(photo.groups);
    expect(jobsOf(photo).every((job) => job.enabled)).toBe(true);
    photo = after(photo, toggleGroup(photo, group.id));
    expect(jobsOf(photo).every((job) => !job.enabled)).toBe(true);
  });
});

describe('setToolProp', () => {
  it('adds the tool with the value, then sets it there, as one undo', () => {
    const first = setToolProp(EMPTY, {
      toolId: 'layer:adjust',
      path: 'layer.brightness',
      value: 10,
      index: 0,
      others: [],
    });
    const added = after(EMPTY, first);
    expect(added.steps.map((step) => step.toolId)).toEqual(['layer:adjust']);
    expect(added.steps[0].values.brightness).toBe(10);
    expect(first?.result).toBe(added.steps[0].id);

    const next = setToolProp(added, {
      toolId: 'layer:adjust',
      path: 'layer.brightness',
      value: 25,
      index: 0,
      others: [],
    });
    const moved = after(added, next);
    expect(moved.steps).toHaveLength(1);
    expect(moved.steps[0].values.brightness).toBe(25);
    // The same key: the store keeps the drag's adding and moving as one undo.
    expect(next?.key).toBe(first?.key);
    expect(first?.live).toBe(true);
  });

  it('keeps what is selected, so the next tool is the photo’s own too', () => {
    const photo = frozen({ ...EMPTY, selection: { kind: 'source' } as const });
    const set = (doc: PhotoDocument, toolId: string, path: string) =>
      after(
        doc,
        setToolProp(doc, { toolId, path, value: 10, index: 0, others: [] }),
      );
    const both = set(
      set(photo, 'layer:adjust', 'layer.brightness'),
      'layer:vignette',
      'edges.amount',
    );
    expect(both.selection).toEqual({ kind: 'source' });
    expect(both.steps.map((step) => step.groupId)).toEqual([
      undefined,
      undefined,
    ]);
  });
});
