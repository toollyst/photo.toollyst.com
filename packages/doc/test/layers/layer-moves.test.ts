import { stepName } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  BOARD_TOOL,
  clippedBy,
  dropLayersOn,
  dropsOn,
  groupIntoBoard,
  insertStep,
  type LayerNode,
  layerTree,
  moveLayers,
  moveLayersBy,
  onlyThingOn,
  type PhotoDocument,
  setOnlyBelow,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** The tree said in words: a layer's name, then what is in it, the highest first. */
const said = (photo: PhotoDocument) => {
  const say = (nodes: LayerNode[]): unknown[] =>
    nodes.toReversed().flatMap((node) => {
      const name =
        node.gathers ??
        node.group?.name ??
        node.step?.name ??
        (node.step && stepName(node.step)) ??
        '';
      return node.inside.length ? [name, say(node.inside)] : [name];
    });
  return say(layerTree(photo));
};

const thing = (photo: PhotoDocument, name: string) =>
  layered(photo, 'layer:shape', { name });

/** A, B and C on layers of their own, C the highest. */
function three() {
  const a = thing(EMPTY, 'A');
  const b = thing(a.photo, 'B');
  const c = thing(b.photo, 'C');
  return { photo: c.photo, a: a.id, b: b.id, c: c.id };
}

/** The three with B and C in a group. */
function grouped() {
  const { photo, a, b, c } = three();
  const made = after(photo, groupIntoBoard(photo, [b, c], 'Group'));
  const group = Object.values(made.groups).find(({ name }) => name === 'Group');
  return { photo: made, a, b, c, group: group?.id ?? '' };
}

const correction = (photo: PhotoDocument, toolId = 'layer:adjust') => {
  const edit = insertStep(
    { ...photo, selection: { kind: 'output' } },
    { toolId, index: photo.steps.length, others: [] },
  );
  return { photo: after(photo, edit), id: edit?.result ?? '' };
};

describe('the layers as they are listed', () => {
  it('lists each layer, and what is in one with several things on it', () => {
    const { photo } = grouped();
    expect(said(photo)).toEqual(['Group', ['C', 'B'], 'A']);
  });

  it('lists things on one layer under it, each by its own name', () => {
    const { photo } = thing(EMPTY, 'A');
    const two = layered(photo, 'layer:text', { onSelected: true });
    const named: PhotoDocument = {
      ...two.photo,
      steps: two.photo.steps.map((step) =>
        step.id === two.id ? { ...step, name: 'Title' } : step,
      ),
    };
    expect(said(named)).toEqual(['A', ['Title', 'Shape']]);
  });

  it('gathers the photo’s own settings, and retouching, when there are several', () => {
    let photo = EMPTY;
    for (const toolId of ['layer:adjust', 'layer:curve']) {
      photo = correction(photo, toolId).photo;
    }
    expect(said(photo)).toEqual(['photo', ['Curves', 'Brightness & color']]);
    photo = correction(photo, 'layer:heal').photo;
    photo = correction(photo, 'layer:clone').photo;
    expect(said(photo)[0]).toBe('retouch');
    expect(said(photo).at(-2)).toBe('photo');
  });

  it('a correction of one thing is under it', () => {
    const a = thing(EMPTY, 'A');
    const curve = correction(a.photo, 'layer:curve');
    const on = after(
      curve.photo,
      setOnlyBelow(curve.photo, curve.id, { on: true }),
    );
    expect(said(on)).toEqual(['A', ['Curves']]);
    const [node] = layerTree(on);
    expect(node.thing?.id).toBe(a.id);
  });
});

describe('moving layers in the list', () => {
  it('goes over or under another', () => {
    const { photo, a, c } = three();
    expect(
      said(after(photo, moveLayers(photo, [a], { at: 'over', id: c }))),
    ).toEqual(['A', 'C', 'B']);
    expect(
      said(after(photo, moveLayers(photo, [c], { at: 'under', id: a }))),
    ).toEqual(['B', 'A', 'C']);
  });

  it('goes in a layer, out of it, and by the side it is dropped at its edge', () => {
    const { photo, a, b, group } = grouped();
    const into = after(photo, moveLayers(photo, [a], { at: 'in', id: group }));
    expect(said(into)).toEqual(['Group', ['A', 'C', 'B']]);
    // Under the lowest of the group: in it, or out of it.
    expect(
      said(after(photo, moveLayers(photo, [a], { at: 'under', id: b }))),
    ).toEqual(['Group', ['C', 'B', 'A']]);
    expect(
      said(after(into, moveLayers(into, [a], { at: 'under', id: group }))),
    ).toEqual(['Group', ['C', 'B'], 'A']);
  });

  it('goes several together, in the order they are in', () => {
    const { photo, a, b, c } = three();
    const d = thing(photo, 'D');
    const moved = after(
      d.photo,
      moveLayers(d.photo, [c, a], { at: 'over', id: d.id }),
    );
    expect(said(moved)).toEqual(['C', 'A', 'D', 'B']);
    expect(moveLayers(moved, [c, a], { at: 'over', id: d.id })).toBeNull();
    expect(b).toBeTruthy();
  });

  it('doesn’t go into itself', () => {
    const { photo, b, group } = grouped();
    expect(moveLayers(photo, [group], { at: 'in', id: group })).toBeNull();
    expect(moveLayers(photo, [group], { at: 'over', id: b })).toBeNull();
  });

  it('leaves the layers and puts copies there', () => {
    const { photo, a, group } = grouped();
    const edit = moveLayers(
      photo,
      [group],
      { at: 'under', id: a },
      { copy: true },
    );
    const copied = after(photo, edit);
    expect(said(copied)).toEqual([
      'Group',
      ['C', 'B'],
      'A',
      'Group copy',
      ['C', 'B'],
    ]);
    expect(new Set(copied.steps.map(({ id }) => id)).size).toBe(
      copied.steps.length,
    );
  });

  it('one press goes past one neighbour, and out at the end of a layer', () => {
    const { photo, a, b, c } = grouped();
    const down = after(photo, moveLayersBy(photo, [c], -1));
    expect(said(down)).toEqual(['Group', ['B', 'C'], 'A']);
    const out = after(down, moveLayersBy(down, [c], -1));
    expect(said(out)).toEqual(['Group', ['B'], 'C', 'A']);
    expect(said(after(photo, moveLayersBy(photo, [a], 1)))).toEqual([
      'A',
      'Group',
      ['C', 'B'],
    ]);
    expect(b).toBeTruthy();
    expect(moveLayersBy(photo, [a], -1)).toBeNull();
  });

  it('things on one layer go past each other in one press', () => {
    const { photo, id } = thing(EMPTY, 'A');
    const two = layered(photo, 'layer:text', { onSelected: true });
    const down = after(two.photo, moveLayersBy(two.photo, [two.id], -1));
    expect(down.steps.map((step) => step.id)).toEqual([
      photo.steps[0].id,
      two.id,
      id,
    ]);
  });
});

describe('layers dropped on another', () => {
  it('go on a layer together, where that one was', () => {
    const { photo, a, c } = three();
    const made = after(photo, dropLayersOn(photo, [c], a, 'group', 'Pair'));
    expect(said(made)).toEqual(['B', 'Pair', ['C', 'A']]);
  });

  it('show only inside it, right over it', () => {
    const { photo, a, c } = three();
    const made = after(photo, dropLayersOn(photo, [c], a, 'inside'));
    expect(said(made)).toEqual(['B', 'C', 'A']);
    expect(clippedBy(made, c)).toBe(
      made.steps.find((step) => step.id === a)?.groupId,
    );
  });

  it('a correction corrects only it, one among several too', () => {
    const { photo } = thing(EMPTY, 'A');
    const two = layered(photo, 'layer:text', { onSelected: true, name: 'T' });
    const curve = correction(two.photo, 'layer:curve');
    expect(dropsOn(curve.photo, [curve.id], two.id).inside).toBe(true);
    const made = after(
      curve.photo,
      dropLayersOn(curve.photo, [curve.id], two.id, 'inside'),
    );
    const own = made.steps.find((step) => step.id === two.id)?.groupId ?? '';
    expect(onlyThingOn(made, own)?.id).toBe(two.id);
    expect(made.steps.find((step) => step.id === curve.id)?.groupId).toBe(own);
    // The other thing on that layer isn't in it.
    expect(made.groups[own].parent).toBe(photo.steps[0].groupId);
  });

  it('hides it by how light it is, and doesn’t show itself', () => {
    const { photo, a, c } = three();
    const made = after(photo, dropLayersOn(photo, [c], a, 'hide'));
    const masked = made.steps.find((step) => step.id === a);
    expect(masked?.values).toMatchObject({
      mask: 'layer',
      maskLuminance: true,
    });
    const own = made.steps.find((step) => step.id === c)?.groupId ?? '';
    expect(made.groups[own].enabled).toBe(false);
  });

  it('says what can’t be', () => {
    const { photo, a } = three();
    const curve = correction(photo, 'layer:curve');
    expect(dropsOn(curve.photo, [a], curve.id).inside).toBe('correction');
    expect(dropsOn(curve.photo, [curve.id], a).hide).toBe(false);
    expect(dropsOn(photo, [a], a)).toEqual({
      group: false,
      inside: false,
      hide: false,
    });
  });
});

it('reads 10,000 layers at once', () => {
  const board = addBoard(EMPTY, {
    name: 'L',
    contents: [{ toolId: 'layer:shape' }],
    others: [],
  });
  const [own, shape] = board?.steps ?? [];
  const photo: PhotoDocument = { ...EMPTY, steps: [], groups: {} };
  for (let i = 0; i < 10_000; i++) {
    const id = `g${i}`;
    photo.steps.push(
      { ...own, id: `${id}o`, groupId: id },
      { ...shape, id: `${id}s`, groupId: id },
    );
    photo.groups[id] = { id, name: id, enabled: true, board: true };
  }
  layerTree(photo);
  const start = performance.now();
  expect(layerTree(photo)).toHaveLength(10_000);
  expect(performance.now() - start).toBeLessThan(200);
  expect(own.toolId).toBe(BOARD_TOOL);
});
