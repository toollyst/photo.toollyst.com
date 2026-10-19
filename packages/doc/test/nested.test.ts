import { readSvg } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  aloneJobs,
  BOARD_TOOL,
  bakePlan,
  copySteps,
  DOCUMENT_VERSION,
  duplicate,
  groupDepth,
  groupIntoBoard,
  groupSpan,
  importSvgLayers,
  insertStep,
  isStepLocked,
  isStepOn,
  jobsOf,
  moveGroup,
  moveIntoBoard,
  moveStep,
  type PhotoDocument,
  psdExportPlan,
  readDocument,
  removeGroup,
  savedDocument,
  setPassThrough,
  settle,
  stepRows,
  toggleGroup,
  toggleLock,
  ungroup,
  withoutSteps,
} from '../src';
import { after, EMPTY, layered, tools } from './fixtures';

/**
 * Layer "Outer" holding a shape, then layer "Inner" in it holding text
 * and an ellipse, then another shape on Outer above it; and a layer "Top"
 * with a shape above Outer.
 */
function nested() {
  const square = layered(EMPTY, 'layer:shape', { name: 'Outer' });
  let photo = square.photo;
  const outer = photo.steps[0].groupId as string;
  // Text and an ellipse on Outer, then grouped into a layer in it.
  const select = (stepId: string): PhotoDocument => ({
    ...photo,
    selection: { kind: 'step', stepId },
  });
  const text = layered(select(square.id), 'layer:text', { onSelected: true });
  photo = text.photo;
  const ellipse = layered(select(text.id), 'layer:shape', {
    onSelected: true,
    values: { shape: 'ellipse' },
  });
  photo = ellipse.photo;
  photo = after(photo, groupIntoBoard(photo, [text.id, ellipse.id], 'Inner'));
  const inner = Object.values(photo.groups).find(
    (group) => group.name === 'Inner',
  )?.id as string;
  // A shape on Outer, above Inner.
  const onOuter = insertStep(photo, {
    toolId: 'layer:shape',
    index: (groupSpan(photo, outer)?.end ?? 0) + 1,
    into: outer,
    others: [],
  });
  photo = after(photo, onOuter);
  const above = { id: onOuter?.result as string };
  const top = layered(photo, 'layer:shape', { name: 'Top' });
  photo = top.photo;
  return {
    photo,
    outer,
    inner,
    top: top.photo.steps.at(-1)?.groupId as string,
    ids: {
      square: square.id,
      text: text.id,
      ellipse: ellipse.id,
      above: above.id,
      topShape: top.id,
    },
  };
}

const groupOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.groupId;

describe('layers in layers', () => {
  it('groups things on a layer into a layer in it (⌘G in a layer)', () => {
    const { photo, outer, inner, ids } = nested();
    expect(photo.groups[inner]).toMatchObject({ board: true, parent: outer });
    expect(photo.groups[outer].parent).toBeUndefined();
    expect(groupDepth(photo, inner)).toBe(1);
    expect(groupOf(photo, ids.text)).toBe(inner);
    expect(groupOf(photo, ids.above)).toBe(outer);
    // Outer's own step, its shape, Inner (own, text, ellipse), the shape
    // above: one run, each layer's own step first.
    expect(tools(photo).slice(0, 6)).toEqual([
      BOARD_TOOL,
      'layer:shape',
      BOARD_TOOL,
      'layer:text',
      'layer:shape',
      'layer:shape',
    ]);
    expect(groupSpan(photo, outer)).toEqual({ start: 0, end: 5 });
    expect(groupSpan(photo, inner)).toEqual({ start: 2, end: 4 });
  });

  it('shows rows per level: the stack, then a layer’s own things', () => {
    const { photo, outer, inner, top } = nested();
    expect(
      stepRows(photo).map((row) =>
        row.kind === 'group' ? row.group.id : row.step.toolId,
      ),
    ).toEqual([outer, top]);
    const span = groupSpan(photo, outer);
    if (!span) throw new Error('no span');
    expect(
      stepRows(photo, span.start + 1, span.end + 1, outer).map((row) =>
        row.kind === 'group' ? row.group.id : row.step.toolId,
      ),
    ).toEqual(['layer:shape', inner, 'layer:shape']);
  });

  it('hides and locks what is in a hidden or locked layer', () => {
    const { photo, outer, ids } = nested();
    const text = photo.steps.find((step) => step.id === ids.text);
    if (!text) throw new Error('no text');
    expect(isStepOn(photo, text)).toBe(true);
    const hidden = after(photo, toggleGroup(photo, outer));
    expect(isStepOn(hidden, text)).toBe(false);
    const locked = after(photo, toggleLock(photo, { groupId: outer }));
    expect(isStepLocked(locked, text)).toBe(true);
    expect(isStepLocked(photo, text)).toBe(false);
  });

  it('tells the worker the boards a step is on, outermost first', () => {
    const { photo, outer, inner, ids } = nested();
    const jobs = jobsOf(photo);
    const of = (id: string) => jobs.find((job) => job.id === id);
    expect(of(ids.square)).toMatchObject({ board: outer });
    expect(of(ids.square)?.nested).toBeUndefined();
    expect(of(ids.text)).toMatchObject({
      board: outer,
      nested: [{ board: inner }],
    });
    const hidden = after(photo, toggleGroup(photo, outer));
    expect(jobsOf(hidden).find((job) => job.id === ids.text)?.enabled).toBe(
      false,
    );
  });

  it('passes a layer through, outer or inner, and back', () => {
    const { photo, outer, inner, ids } = nested();
    // By its own step's id, as by its group id.
    const own = photo.steps.find(
      (step) => step.groupId === inner && step.toolId === BOARD_TOOL,
    );
    const through = after(photo, setPassThrough(photo, own?.id ?? '', true));
    expect(through.groups[inner].passThrough).toBe(true);
    expect(setPassThrough(through, inner, true)).toBeNull();
    const text = jobsOf(through).find((job) => job.id === ids.text);
    expect(text?.nested).toEqual([{ board: inner, boardFrom: 'below' }]);
    const both = after(through, setPassThrough(through, outer, true));
    expect(jobsOf(both).find((job) => job.id === ids.square)?.boardFrom).toBe(
      'below',
    );
    // As a Photoshop file: the picture up to it, as an adjustment layer.
    expect(psdExportPlan(both).layers.some((layer) => layer.children)).toBe(
      false,
    );
    const back = after(both, setPassThrough(both, inner, false));
    expect(back.groups[inner]).not.toHaveProperty('passThrough');
    // Only a layer (a board) passes through.
    expect(setPassThrough(photo, ids.text, true)).toBeNull();
  });

  it('draws a layer in a layer alone from that layer, hidden or not', () => {
    const { photo, outer, inner, ids } = nested();
    const hidden = after(photo, toggleGroup(photo, outer));
    const jobs = aloneJobs(hidden, inner);
    expect(jobs.map((job) => job.id)).toEqual(
      photo.steps
        .filter((step) => step.groupId === inner)
        .map((step) => step.id),
    );
    // Its own board is the outermost there, and shown.
    expect(jobs.every((job) => job.board === inner && !job.nested)).toBe(true);
    expect(jobs.every((job) => job.enabled)).toBe(true);
    // The outer one alone keeps the inner one a layer in it.
    const whole = aloneJobs(photo, outer);
    expect(whole.find((job) => job.id === ids.text)).toMatchObject({
      board: outer,
      nested: [{ board: inner }],
    });
    // Bare (as a bake takes it): what is on Outer loose, Inner a layer.
    const bare = aloneJobs(photo, outer, { unmixed: true });
    expect(bare.find((job) => job.id === ids.square)?.board).toBeUndefined();
    expect(bare.find((job) => job.id === ids.text)).toMatchObject({
      board: inner,
    });
  });

  it('ungroups one level: the inner layer’s things go on the outer one', () => {
    const { photo, outer, inner, ids } = nested();
    const done = after(photo, ungroup(photo, inner));
    expect(done.groups[inner]).toBeUndefined();
    expect(groupOf(done, ids.text)).toBe(outer);
    expect(groupOf(done, ids.ellipse)).toBe(outer);
    // Ungrouping the outer one leaves the inner one at the top.
    const outerGone = after(photo, ungroup(photo, outer));
    expect(outerGone.groups[inner].parent).toBeUndefined();
    expect(groupOf(outerGone, ids.square)).toBeUndefined();
  });

  it('puts one thing among others on a layer on a layer in it; one alone stays', () => {
    const { photo, outer, ids } = nested();
    const done = after(photo, groupIntoBoard(photo, [ids.square], 'Own'));
    const own = Object.values(done.groups).find((g) => g.name === 'Own');
    expect(own?.parent).toBe(outer);
    expect(groupOf(done, ids.square)).toBe(own?.id);
    // Alone on its layer: that layer is already its group.
    expect(groupIntoBoard(done, [ids.square], 'Again')).toBeNull();
  });

  it('groups layers into a new layer, as layers in it', () => {
    const { photo, outer, top } = nested();
    const done = after(photo, groupIntoBoard(photo, [outer, top], 'Both'));
    const both = Object.values(done.groups).find(
      (group) => group.name === 'Both',
    );
    if (!both) throw new Error('no layer');
    expect(both.parent).toBeUndefined();
    expect(done.groups[outer].parent).toBe(both.id);
    expect(done.groups[top].parent).toBe(both.id);
    expect(done.steps[0]).toMatchObject({
      toolId: BOARD_TOOL,
      groupId: both.id,
    });
    expect(groupSpan(done, both.id)).toEqual({
      start: 0,
      end: done.steps.length - 1,
    });
  });

  it('moves a thing or a layer into a layer and out again', () => {
    const { photo, outer, inner, top, ids } = nested();
    // The top layer's shape onto Inner, on top of what is on it.
    const into = after(photo, moveIntoBoard(photo, ids.topShape, inner));
    expect(groupOf(into, ids.topShape)).toBe(inner);
    const span = groupSpan(into, inner);
    expect(into.steps[span?.end ?? -1].id).toBe(ids.topShape);
    // The whole Top layer into Outer.
    const layer = after(photo, moveIntoBoard(photo, top, outer));
    expect(layer.groups[top].parent).toBe(outer);
    expect(groupSpan(layer, outer)?.end).toBe(layer.steps.length - 1);
    // Inner out of every layer: on top of the stack.
    const out = after(photo, moveIntoBoard(photo, inner, null));
    expect(out.groups[inner].parent).toBeUndefined();
    expect(out.steps.at(-1)?.id).toBe(ids.ellipse);
    // Not into itself.
    expect(moveIntoBoard(photo, outer, inner)).toBeNull();
  });

  it('moves a layer past the top of the one it is in, out of it', () => {
    const { photo, outer, inner } = nested();
    // Up past the shape above it, then out.
    const once = after(photo, moveGroup(photo, inner, 1));
    expect(once.groups[inner].parent).toBe(outer);
    const twice = after(once, moveGroup(once, inner, 1));
    expect(twice.groups[inner].parent).toBeUndefined();
    const span = groupSpan(twice, outer);
    const own = groupSpan(twice, inner);
    expect((own?.start ?? 0) > (span?.end ?? 0)).toBe(true);
  });

  it('moves a step up into the layer above it, as ⌘] does', () => {
    const { photo, inner, ids } = nested();
    const index = photo.steps.findIndex((step) => step.id === ids.square);
    const moved = after(photo, moveStep(photo, index, index + 1));
    expect(groupOf(moved, ids.square)).toBe(inner);
  });

  it('duplicates and removes a layer with the layers in it', () => {
    const { photo, outer, inner } = nested();
    const copied = after(
      photo,
      duplicate(photo, { kind: 'group', groupId: outer }),
    );
    const copies = Object.values(copied.groups).filter(
      (group) => !photo.groups[group.id],
    );
    expect(copies.map((group) => group.name).sort()).toEqual([
      'Inner',
      'Outer copy',
    ]);
    const outerCopy = copies.find((group) => group.name === 'Outer copy');
    const innerCopy = copies.find((group) => group.name === 'Inner');
    expect(innerCopy?.parent).toBe(outerCopy?.id);
    expect(outerCopy?.parent).toBeUndefined();
    expect(copied.groups[inner].parent).toBe(outer);

    const removed = after(photo, removeGroup(photo, outer));
    expect(removed.groups[outer]).toBeUndefined();
    expect(removed.groups[inner]).toBeUndefined();
  });

  it('lets a layer that held only an emptied layer go with it', () => {
    const { photo, inner, ids } = nested();
    const only: PhotoDocument = settle(photo, {
      steps: withoutSteps(photo, [ids.square, ids.above]),
      selection: photo.selection,
    });
    const gone = settle(only, {
      steps: withoutSteps(only, [ids.text, ids.ellipse]),
      selection: only.selection,
    });
    expect(gone.groups[inner]).toBeUndefined();
    expect(Object.values(gone.groups).map((group) => group.name)).toEqual([
      'Top',
    ]);
  });

  it('keeps a layer’s steps together, however an edit left them', () => {
    const { photo, outer, ids } = nested();
    const square = photo.steps.find((step) => step.id === ids.square);
    if (!square) throw new Error('no square');
    // Put Outer's shape at the very end.
    const apart = settle(photo, {
      steps: [...photo.steps.filter((step) => step !== square), square],
      selection: photo.selection,
    });
    const span = groupSpan(apart, outer);
    expect(apart.steps.slice(span?.start, (span?.end ?? 0) + 1)).toContain(
      apart.steps.find((step) => step.id === ids.square),
    );
    expect(tools(apart).at(-2)).toBe(BOARD_TOOL);
  });

  it('adds a layer in a layer, and next to a selected layer in one', () => {
    const { photo, outer, inner } = nested();
    const added = after(
      photo,
      addBoard(photo, { name: 'New', others: [], parent: outer }),
    );
    const made = Object.values(added.groups).find(
      (group) => group.name === 'New',
    );
    expect(made?.parent).toBe(outer);
    expect(groupSpan(added, outer)?.end).toBe(
      groupSpan(added, made?.id ?? '')?.end,
    );
    const beside = after(
      photo,
      addBoard(
        { ...photo, selection: { kind: 'group', groupId: inner } },
        { name: 'Beside', others: [] },
      ),
    );
    expect(
      Object.values(beside.groups).find((group) => group.name === 'Beside')
        ?.parent,
    ).toBe(outer);
  });

  it('copies layers in layers to another photo', () => {
    const { photo } = nested();
    const copied = after(EMPTY, copySteps(photo, 'Photo'));
    const names = (doc: PhotoDocument) =>
      Object.values(doc.groups)
        .map((group) => [
          group.name,
          group.parent ? doc.groups[group.parent].name : null,
        ])
        .sort();
    expect(names(copied)).toEqual(names(photo));
  });

  it('merges a layer in a layer as one, inside the layer it is in', () => {
    const { photo, outer, inner, ids } = nested();
    const plan = bakePlan(photo, { kind: 'merge', ids: [inner] });
    if (!plan) throw new Error('no plan');
    // Merged down onto Outer's shape; Inner drawn as itself alone.
    expect(plan.draw.find((job) => job.id === ids.text)).toMatchObject({
      board: inner,
    });
    expect(plan.draw.find((job) => job.id === ids.square)?.board).toBe(
      undefined,
    );
    expect(groupOf(photo, ids.square)).toBe(outer);
  });

  it('saves and reads layers in layers, a lost or looping parent dropped', () => {
    const { photo, outer, inner } = nested();
    const kept = savedDocument(photo);
    expect(kept.version).toBe(DOCUMENT_VERSION);
    expect(readDocument(kept).groups[inner].parent).toBe(outer);
    const broken = {
      ...kept,
      groups: {
        ...kept.groups,
        [inner]: { ...kept.groups[inner], parent: 'gone' },
        [outer]: { ...kept.groups[outer], parent: outer },
      },
    };
    const read = readDocument(broken);
    expect(read.groups[inner].parent).toBeUndefined();
    expect(read.groups[outer].parent).toBeUndefined();
    // A document from before layers held layers reads as it was.
    expect(readDocument({ ...kept, version: 4 }).groups[inner].parent).toBe(
      outer,
    );
  });

  it('writes a layer with layers in it as a group of a Photoshop file', () => {
    const { photo, inner } = nested();
    const plan = psdExportPlan(photo);
    const outerLayer = plan.layers.find((layer) => layer.name === 'Outer');
    expect(outerLayer?.children?.map((layer) => layer.name)).toEqual([
      'Shape',
      'Inner',
      'Shape',
    ]);
    const innerLayer = outerLayer?.children?.[1];
    // A layer without layers in it is one layer of the file, drawn alone.
    expect(innerLayer?.children).toBeUndefined();
    expect(innerLayer?.plan.draw[0]).toMatchObject({ board: inner });
    expect(innerLayer?.plan.draw[0].nested).toBeUndefined();
    // Hidden, the group of the file is; what is in it keeps its own.
    const hidden = psdExportPlan(
      after(
        photo,
        toggleGroup(photo, outerLayer ? (photo.steps[0].groupId ?? '') : ''),
      ),
    ).layers.find((layer) => layer.name === 'Outer');
    expect(hidden?.hidden).toBe(true);
    expect(hidden?.children?.every((layer) => !layer.hidden)).toBe(true);
  });

  it('opens an SVG group with its own opacity in a group as a layer in that layer', () => {
    const drawing = readSvg(`<svg width="100" height="100">
      <g id="Logo"><rect width="10" height="10"/><g id="Faded" opacity="0.5"><rect width="50" height="50"/><rect x="25" width="50" height="50"/></g></g>
    </svg>`);
    const made = after(
      EMPTY,
      importSvgLayers(EMPTY, drawing, {
        frame: { width: 100, height: 100 },
        name: 'logo',
      }),
    );
    const logo = Object.values(made.groups).find((g) => g.name === 'Logo');
    const faded = Object.values(made.groups).find((g) => g.name === 'Faded');
    expect(faded?.parent).toBe(logo?.id);
    const own = made.steps.find(
      (step) => step.groupId === faded?.id && step.toolId === BOARD_TOOL,
    );
    expect(own?.values.opacity).toBe(50);
    expect(
      made.steps
        .filter(
          (step) => step.groupId === faded?.id && step.toolId !== BOARD_TOOL,
        )
        .map((step) => step.values.opacity),
    ).toEqual([100, 100]);
  });
});
