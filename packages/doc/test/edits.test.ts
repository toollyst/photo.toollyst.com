import { getTool } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  appendTool,
  applySteps,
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
  recipeSteps,
  removeGroup,
  removeStep,
  removeTools,
  sameSteps,
  setGroupStrength,
  setToolProp,
  settle,
  stepRows,
  toggleGroup,
  toggleStep,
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
    const one = add(frozen(EMPTY), 'adjust-colors');
    const edit = insertStep(one, {
      toolId: 'blur-image',
      index: 0,
      others: [],
    });
    const two = after(one, edit);
    expect(tools(two)).toEqual(['blur-image', 'adjust-colors']);
    expect(edit?.label).toBe(`Add ${nameOf('blur-image')}`);
    expect(two.selection).toEqual({ kind: 'step', stepId: edit?.result });
    expect(two.steps[0].id).toBe(edit?.result);
  });

  it('does nothing for a tool it does not know', () => {
    expect(
      insertStep(EMPTY, { toolId: 'no-such-tool', index: 0, others: [] }),
    ).toBeNull();
  });

  it('keeps canvas steps first and export steps last, wherever they go in', () => {
    let photo = add(frozen(EMPTY), 'compress-image');
    photo = add(photo, 'adjust-colors');
    photo = add(photo, 'resize-image');
    expect(tools(photo)).toEqual([
      'resize-image',
      'adjust-colors',
      'compress-image',
    ]);
  });

  it('brings a tool with companions as a group named for it', () => {
    const photo = add(frozen(EMPTY), 'disposable-camera');
    expect(photo.steps.length).toBeGreaterThan(1);
    const [group] = Object.values(photo.groups);
    expect(group).toMatchObject({
      name: nameOf('disposable-camera'),
      toolId: 'disposable-camera',
    });
    expect(photo.steps.every((step) => step.groupId === group.id)).toBe(true);
  });

  it('puts a second tool on the selected lone tool: one layer of tools', () => {
    const one = add(frozen(EMPTY), 'adjust-colors');
    const two = add(one, 'sharpen-image', 1);
    const [layer] = Object.values(two.groups);
    expect(layer).toMatchObject({
      name: nameOf('adjust-colors'),
      board: true,
      adjusts: true,
    });
    expect(tools(two)).toEqual([BOARD_TOOL, 'adjust-colors', 'sharpen-image']);
    expect(two.steps.every((step) => step.groupId === layer.id)).toBe(true);
  });

  it('fills a tool that combines photos with the other open photos', () => {
    const photo = after(
      EMPTY,
      insertStep(EMPTY, { toolId: 'collage', index: 0, others: ['a', 'b'] }),
    );
    const picked = Object.values(photo.steps[0].values).find(
      (value) => Array.isArray(value) && value.includes('a'),
    );
    expect(picked).toEqual(['a', 'b']);
  });
});

describe('appendTool', () => {
  it('adds a tool to a photo just opened, as a Quick recipe when asked', () => {
    const plain = after(
      EMPTY,
      appendTool(EMPTY, { toolId: 'blur-image', others: [] }),
    );
    expect(plain.selection).toEqual({
      kind: 'step',
      stepId: plain.steps[0].id,
    });

    const quick = after(
      EMPTY,
      appendTool(EMPTY, {
        toolId: 'blur-image',
        group: { name: 'Blur', quick: true },
        others: [],
      }),
    );
    expect(quick.selection).toEqual({ kind: 'output' });
    expect(Object.values(quick.groups)[0]).toMatchObject({ quick: true });
  });
});

describe('applySteps', () => {
  const recipe = (name: string, toolId: string) => ({
    steps: [{ toolId }],
    label: `Apply ${name}`,
    group: { name, quick: true },
    others: [],
  });

  it('adds a recipe as one group and selects it', () => {
    const photo = after(
      EMPTY,
      applySteps(EMPTY, {
        steps: [{ toolId: 'adjust-colors' }, { toolId: 'sharpen-image' }],
        label: 'Apply Pop',
        group: { name: 'Pop' },
        others: [],
      }),
    );
    const [group] = Object.values(photo.groups);
    expect(photo.selection).toEqual({ kind: 'group', groupId: group.id });
    expect(stepRows(photo)).toMatchObject([
      { kind: 'group', start: 0, end: 1 },
    ]);
  });

  it('replaces the Quick recipe in its place and keeps what Pro added', () => {
    let photo = after(EMPTY, applySteps(EMPTY, recipe('Soft', 'blur-image')));
    photo = add(photo, 'add-vignette');
    photo = after(photo, applySteps(photo, recipe('Sharp', 'sharpen-image')));
    expect(tools(photo)).toEqual(['sharpen-image', 'add-vignette']);
    expect(Object.values(photo.groups).map((group) => group.name)).toEqual([
      'Sharp',
    ]);
    expect(photo.selection).toEqual({ kind: 'output' });
  });

  it('puts a look under every layer when asked, and keeps it there', () => {
    let photo = add(EMPTY, 'add-vignette');
    photo = after(
      photo,
      applySteps(photo, { ...recipe('Warm', 'adjust-colors'), under: true }),
    );
    expect(tools(photo)).toEqual(['adjust-colors', 'add-vignette']);
    photo = after(
      photo,
      applySteps(photo, { ...recipe('Mono', 'black-and-white'), under: true }),
    );
    expect(tools(photo)).toEqual(['black-and-white', 'add-vignette']);
  });

  it('does nothing when no step is of a known tool', () => {
    expect(
      applySteps(EMPTY, {
        steps: [{ toolId: 'no-such-tool' }],
        label: 'Apply',
        others: [],
      }),
    ).toBeNull();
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
    const photo = add(frozen(EMPTY), 'disposable-camera');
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
    ).toEqual([
      nameOf('disposable-camera'),
      `${nameOf('disposable-camera')} copy`,
    ]);
  });

  it('removes a group with its steps; an empty group never stays', () => {
    const photo = add(frozen(EMPTY), 'disposable-camera');
    const [group] = Object.values(photo.groups);
    const none = after(photo, removeGroup(photo, group.id));
    expect(none).toEqual({ ...EMPTY });
  });
});

describe('steps', () => {
  it('removing the selected step selects the one before it', () => {
    let photo = add(frozen(EMPTY), 'blur-image');
    photo = after(
      photo,
      insertStep(photo, { toolId: 'add-vignette', index: 0, others: [] }),
    );
    // [vignette (selected), blur]
    photo = after(photo, removeStep(photo, 0));
    expect(photo.selection).toEqual({ kind: 'output' });
    expect(tools(photo)).toEqual(['blur-image']);
  });

  it('removes every step of some tools in one edit, and the selection with them', () => {
    // Each on its own (with a tool selected, the next would join it).
    const apart = (doc: PhotoDocument) =>
      frozen({ ...doc, selection: { kind: 'output' } as const });
    let photo = add(apart(add(frozen(EMPTY), 'blur-image')), 'adjust-colors');
    photo = add(apart(photo), 'add-vignette');
    // [blur, adjust, vignette (selected)]
    const edit = removeTools(photo, ['adjust-colors', 'add-vignette']);
    expect(edit?.label).toBe('Reset');
    photo = after(photo, edit);
    expect(tools(photo)).toEqual(['blur-image']);
    expect(photo.selection).toEqual({ kind: 'source' });
    expect(removeTools(photo, ['adjust-colors'])).toBeNull();
  });

  it('removes only the photo’s own steps of those tools, never a look’s', () => {
    let photo = after(
      EMPTY,
      applySteps(EMPTY, {
        steps: [{ toolId: 'adjust-colors' }],
        label: 'Apply Pop',
        group: { name: 'Pop', quick: true },
        others: [],
      }),
    );
    expect(removeTools(photo, ['adjust-colors'])).toBeNull();
    photo = add(
      frozen({ ...photo, selection: { kind: 'source' } }),
      'adjust-colors',
    );
    photo = after(photo, removeTools(photo, ['adjust-colors']));
    expect(photo.steps).toHaveLength(1);
    expect(photo.steps[0].groupId).toBeDefined();
  });

  it('moves a step, and not at all onto itself', () => {
    let photo = add(frozen(EMPTY), 'blur-image');
    photo = after(
      photo,
      insertStep(photo, { toolId: 'add-vignette', index: 0, others: [] }),
    );
    expect(moveStep(photo, 0, 0)).toBeNull();
    expect(tools(after(photo, moveStep(photo, 0, 1)))).toEqual([
      'blur-image',
      'add-vignette',
    ]);
  });

  it('marks slider edits live and merges them by step', () => {
    const photo = add(frozen(EMPTY), 'blur-image');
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
    let from = add(frozen(EMPTY), 'adjust-colors');
    from = after(
      from,
      insertStep(from, { toolId: 'collage', index: 0, others: ['x'] }),
    );
    const copy = after(EMPTY, copySteps(from, 'beach.jpg'));
    expect(tools(copy)).toEqual(['adjust-colors']);
    expect(copy.steps[0].id).not.toBe(
      from.steps.find((step) => step.toolId === 'adjust-colors')?.id,
    );
    expect(copySteps(from, 'beach.jpg').label).toBe(
      'Copy steps from beach.jpg',
    );
  });
});

describe('recipeSteps', () => {
  it('saves the steps that are on, layers by name, or only those asked for', () => {
    let photo = add(EMPTY, 'blur-image');
    const added = addBoard(photo, {
      name: 'Title',
      contents: [{ toolId: 'layer:text' }],
      others: [],
    });
    photo = after(photo, added);
    // With nothing selected, the next tool goes on top by itself.
    photo = add({ ...photo, selection: { kind: 'output' } }, 'adjust-colors');
    photo = after(photo, toggleStep(photo, 0));
    const [board] = Object.values(photo.groups);

    const all = recipeSteps(photo);
    expect(all.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:text',
      'adjust-colors',
    ]);
    expect(all[1]).toMatchObject({ board: 'Title' });
    // A group's id names its steps.
    expect(recipeSteps(photo, [board.id]).map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:text',
    ]);
    const last = photo.steps.at(-1)?.id ?? '';
    expect(recipeSteps(photo, [last]).map((step) => step.toolId)).toEqual([
      'adjust-colors',
    ]);
  });
});

describe('what the render worker gets', () => {
  it('bypasses the steps of a hidden group and dials a look down by strength', () => {
    let photo = after(
      EMPTY,
      applySteps(EMPTY, {
        steps: [{ toolId: 'adjust-colors', values: { brightness: 40 } }],
        label: 'Apply Bright',
        group: { name: 'Bright' },
        others: [],
      }),
    );
    const [group] = Object.values(photo.groups);
    const full = jobsOf(photo);
    expect(full[0].enabled).toBe(true);

    photo = after(photo, setGroupStrength(photo, group.id, 50));
    expect(photo.groups[group.id].strength).toBe(50);
    expect(jobsOf(photo)[0].layers).not.toEqual(full[0].layers);

    photo = after(photo, toggleGroup(photo, group.id));
    expect(jobsOf(photo)[0].enabled).toBe(false);
  });
});

describe('setToolProp', () => {
  it('adds the tool with the value, then sets it there, as one undo', () => {
    const first = setToolProp(EMPTY, {
      toolId: 'adjust-colors',
      path: 'light.brightness',
      value: 10,
      index: 0,
      others: [],
    });
    const added = after(EMPTY, first);
    expect(added.steps.map((step) => step.toolId)).toEqual(['adjust-colors']);
    expect(added.steps[0].values.brightness).toBe(10);
    expect(first?.result).toBe(added.steps[0].id);

    const next = setToolProp(added, {
      toolId: 'adjust-colors',
      path: 'light.brightness',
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

  it('leaves a look’s step of the tool alone: the photo gets its own', () => {
    const look = after(
      EMPTY,
      applySteps(EMPTY, {
        steps: [{ toolId: 'adjust-colors', values: { contrast: 6 } }],
        label: 'Apply Pop',
        group: { name: 'Pop', quick: true },
        others: [],
      }),
    );
    const photo = after(
      look,
      setToolProp(
        { ...look, selection: { kind: 'source' } },
        {
          toolId: 'adjust-colors',
          path: 'light.brightness',
          value: 10,
          index: 1,
          others: [],
        },
      ),
    );
    expect(photo.steps).toHaveLength(2);
    const [inLook, own] = photo.steps;
    expect(inLook.values.brightness ?? 0).toBe(0);
    expect(own.groupId).toBeUndefined();
    expect(own.values.brightness).toBe(10);
  });

  it('keeps what is selected, so the next tool is the photo’s own too', () => {
    const photo = frozen({ ...EMPTY, selection: { kind: 'source' } as const });
    const set = (doc: PhotoDocument, toolId: string, path: string) =>
      after(
        doc,
        setToolProp(doc, { toolId, path, value: 10, index: 0, others: [] }),
      );
    const both = set(
      set(photo, 'adjust-colors', 'light.brightness'),
      'add-vignette',
      'edges.amount',
    );
    expect(both.selection).toEqual({ kind: 'source' });
    expect(both.steps.map((step) => step.groupId)).toEqual([
      undefined,
      undefined,
    ]);
  });
});
