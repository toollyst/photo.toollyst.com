import {
  addBoard,
  addLayer,
  BOARD_TOOL,
  developRawEdit,
  type Edit,
  groupChain,
  type PhotoDocument,
  type Selection,
  settle,
  toggleLock,
  toggleStep,
} from '@photo/doc';
import type { Photo } from '@photo/editor';
import { describe, expect, test } from 'vitest';

import {
  addOverEdit,
  overIndex,
  pickOwnEdit,
} from '../src/features/add-items/model/over';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const after = (photo: PhotoDocument, edit: Edit<unknown> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
};
const unselected = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  selection: { kind: 'output' },
});
const add = (photo: PhotoDocument, toolId: string, name = 'Layer') =>
  after(photo, addLayer(unselected(photo), { toolId, name }, []));

const idOf = (photo: PhotoDocument, toolId: string, nth = 0) => {
  const step = photo.steps.filter((each) => each.toolId === toolId)[nth];
  if (!step) throw new Error(`no ${toolId}`);
  return step.id;
};
const step = (photo: PhotoDocument, toolId: string, nth = 0): Selection => ({
  kind: 'step',
  stepId: idOf(photo, toolId, nth),
});

/**
 * The photo, a crop, Brightness, a text, an outer layer holding a shape and
 * an inner layer with a fill, then a blur on top.
 */
function made(): PhotoDocument {
  let photo = add(EMPTY, 'layer:crop');
  photo = add(photo, 'layer:adjust');
  photo = add(photo, 'layer:text', 'Text');
  photo = after(
    photo,
    addBoard(unselected(photo), {
      name: 'Outer',
      contents: [{ toolId: 'layer:shape' }],
      others: [],
    }),
  );
  const outer = photo.steps.find((each) => each.toolId === 'layer:shape');
  photo = after(
    photo,
    addBoard(unselected(photo), {
      name: 'Inner',
      contents: [{ toolId: 'layer:fill' }],
      others: [],
      parent: outer?.groupId,
    }),
  );
  return add(photo, 'layer:blur');
}

/** A curve laid over the selection: where it is, and what else changed. */
function lay(photo: PhotoDocument, selection: Selection) {
  const before = { ...photo, selection };
  const now = after(
    before,
    addOverEdit(before as Photo, { toolId: 'layer:curve' }, []),
  );
  const index = now.steps.findIndex((each) => each.toolId === 'layer:curve');
  const curve = now.steps[index];
  // Nothing else is made, moved or changed, and it is on no layer.
  expect(curve.groupId).toBeUndefined();
  expect(curve.enabled).toBe(true);
  expect(curve.locked).toBeFalsy();
  expect(now.steps.filter((each) => each !== curve)).toEqual(photo.steps);
  expect(now.groups).toEqual(photo.groups);
  expect(now.selection).toEqual({ kind: 'step', stepId: curve.id });
  return {
    under: now.steps[index - 1]?.toolId,
    over: now.steps[index + 1]?.toolId,
  };
}

const TOP = { under: 'layer:blur', over: undefined };
/** Over the photo's own adjustments, under the first text, shape or picture. */
const ON_PHOTO = { under: 'layer:adjust', over: BOARD_TOOL };
/** Over the outer layer and all in it, under the blur. */
const OVER_OUTER = { under: 'layer:fill', over: 'layer:blur' };

describe('where an adjustment goes', () => {
  const photo = made();
  const groupOf = (toolId: string) => {
    const groupId = photo.steps.find((each) => each.toolId === toolId)?.groupId;
    if (!groupId) throw new Error(`no layer with ${toolId}`);
    return groupId;
  };

  test('the inner layer is in the outer one', () => {
    expect(groupChain(photo.groups, groupOf('layer:fill'))).toEqual([
      groupOf('layer:fill'),
      groupOf('layer:shape'),
    ]);
  });

  test('nothing selected: on top', () => {
    expect(lay(photo, { kind: 'output' })).toEqual(TOP);
  });

  test('the photo, its crop or its Camera RAW: right on the photo', () => {
    expect(lay(photo, { kind: 'source' })).toEqual(ON_PHOTO);
    expect(lay(photo, step(photo, 'layer:crop'))).toEqual(ON_PHOTO);
    const raw = after(photo, developRawEdit(photo, 'linear', {}));
    expect(lay(raw, step(raw, 'layer:raw'))).toEqual(ON_PHOTO);
  });

  test('an adjustment or effect: right over it', () => {
    expect(lay(photo, step(photo, 'layer:adjust'))).toEqual(ON_PHOTO);
    expect(lay(photo, step(photo, 'layer:blur'))).toEqual(TOP);
  });

  test('a layer, or what is on it: over the outermost one', () => {
    expect(lay(photo, step(photo, 'layer:text'))).toEqual({
      under: 'layer:text',
      over: BOARD_TOOL,
    });
    for (const toolId of ['layer:shape', 'layer:fill']) {
      expect(lay(photo, step(photo, toolId)), toolId).toEqual(OVER_OUTER);
      expect(
        lay(photo, { kind: 'group', groupId: groupOf(toolId) }),
        `the layer of ${toolId}`,
      ).toEqual(OVER_OUTER);
    }
    // The inner layer's own step.
    expect(lay(photo, step(photo, BOARD_TOOL, 2))).toEqual(OVER_OUTER);
  });

  test('an empty layer: over it, not in it', () => {
    const empty = add(photo, BOARD_TOOL);
    expect(lay(empty, step(empty, BOARD_TOOL, 3))).toEqual({
      under: BOARD_TOOL,
      over: undefined,
    });
  });

  test('a group of adjustments, on the photo or on a layer: over the outermost', () => {
    const groupId = 'recipe';
    const grouped: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((each) =>
        each.toolId === 'layer:adjust' ? { ...each, groupId } : each,
      ),
      groups: {
        ...photo.groups,
        [groupId]: { id: groupId, enabled: true, name: 'Group' },
      },
    };
    expect(lay(grouped, { kind: 'group', groupId })).toEqual(ON_PHOTO);
    expect(lay(grouped, step(grouped, 'layer:adjust'))).toEqual(ON_PHOTO);
    // The same group on the inner layer.
    const nested: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((each) =>
        each.toolId === 'layer:fill' ? { ...each, groupId } : each,
      ),
      groups: {
        ...photo.groups,
        [groupId]: {
          id: groupId,
          enabled: true,
          name: 'Group',
          parent: groupOf('layer:fill'),
        },
      },
    };
    expect(lay(nested, step(nested, 'layer:fill'))).toEqual(OVER_OUTER);
  });

  test('a locked or hidden one stays as it is, the new one is neither', () => {
    const blur = photo.steps.length - 1;
    const hidden = after(photo, toggleStep(photo, blur));
    expect(lay(hidden, step(hidden, 'layer:blur'))).toEqual(TOP);
    const locked = after(
      photo,
      toggleLock(photo, { stepId: idOf(photo, 'layer:blur') }),
    );
    expect(lay(locked, step(locked, 'layer:blur'))).toEqual(TOP);
  });

  test('a selection of something gone: on top', () => {
    const gone = { ...photo, selection: { kind: 'step', stepId: 'gone' } };
    expect(overIndex(gone as Photo)).toBe(photo.steps.length);
  });
});

describe('the photo’s own adjustment, there already', () => {
  test('is picked, shown again, and nothing is added', () => {
    const photo = made();
    const at = photo.steps.findIndex((each) => each.toolId === 'layer:adjust');
    const hidden = after(photo, toggleStep(photo, at));
    expect(hidden.steps[at].enabled).toBe(false);
    const now = after(hidden, pickOwnEdit(hidden as Photo, hidden.steps[at]));
    expect(now.steps).toEqual(photo.steps);
    expect(now.selection).toEqual(step(photo, 'layer:adjust'));
  });
});
