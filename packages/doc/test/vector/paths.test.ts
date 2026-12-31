import {
  combinePaths,
  type FormValues,
  type Paper,
  type PathData,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  convertToPath,
  isCombinable,
  makeCompoundPath,
  type PhotoDocument,
  releaseCompoundPath,
  replaceWithPath,
  settle,
  shapeOutlines,
} from '../../src';
import { EMPTY, layered, tools } from '../fixtures';

const lib = paper as unknown as Paper;
const FRAME = { width: 1000, height: 500 };

/** A shape on a layer of its own, with nothing selected after. */
const shape = (photo: PhotoDocument, values: FormValues) =>
  layered(photo, 'layer:shape', { values });

describe('convertToPath', () => {
  it('turns a shape into a path that keeps its box and look, as one edit', () => {
    const { photo, id } = shape(EMPTY, {
      shape: 'rect',
      radius: 20,
      placement: { x: 0.1, y: 0.2, width: 0.4, height: 0.5, rotation: 15 },
      fillStyle: 'gradient',
      fill: '#ff0000',
      fillStops: [{ at: 40, color: '#ffff00' }],
      strokeWidth: 1,
      stroke: '#00ff00',
      opacity: 60,
      blend: 'multiply',
      mask: 'ellipse',
    });
    const edit = convertToPath(photo, id, FRAME);
    expect(edit?.label).toBe('Convert to path');
    if (!edit) return;
    const after = settle(photo, edit);
    expect(tools(after)).toEqual([BOARD_TOOL, 'layer:path']);
    const step = after.steps[1];
    expect(step.id).toBe(edit.result);
    expect(step.groupId).toBe(photo.steps[1].groupId);
    expect(after.selection).toEqual({ kind: 'step', stepId: edit.result });
    expect(step.values).toMatchObject({
      placement: { x: 0.1, y: 0.2, width: 0.4, height: 0.5, rotation: 15 },
      fillStyle: 'gradient',
      fill: '#ff0000',
      fillStops: [{ at: 40, color: '#ffff00' }],
      strokeWidth: 1,
      stroke: '#00ff00',
      opacity: 60,
      blend: 'multiply',
      mask: 'ellipse',
    });
    // Four corners, each a curve between two points.
    const path = step.values.path as PathData;
    expect(path).toHaveLength(1);
    expect(path[0].closed).toBe(true);
    expect(path[0].points).toHaveLength(8);
    expect(step.values).not.toHaveProperty('shape');
  });

  it('turns every kind of shape; a line into an open path', () => {
    for (const kind of [
      'rect',
      'ellipse',
      'polygon',
      'star',
      'arrow',
      'bubble',
      'line',
    ]) {
      const { photo, id } = shape(EMPTY, { shape: kind });
      const edit = convertToPath(photo, id, FRAME);
      const path = edit?.steps.find((step) => step.id === edit.result)?.values
        .path as PathData;
      expect(path?.[0]?.closed, kind).toBe(kind !== 'line');
    }
  });

  it('does nothing to what is not a shape', () => {
    const { photo } = shape(EMPTY, { shape: 'rect' });
    expect(convertToPath(photo, photo.steps[0].id, FRAME)).toBeNull();
    expect(convertToPath(photo, 'gone', FRAME)).toBeNull();
  });
});

describe('combining shapes', () => {
  /** Two squares, 200 px, overlapping by half, each on its own layer. */
  function twoSquares() {
    const one = shape(EMPTY, {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    });
    const two = shape(one.photo, {
      shape: 'ellipse',
      fill: '#0000ff',
      placement: { x: 0.2, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
    });
    return { photo: two.photo, ids: [one.id, two.id] };
  }

  it('reads filled shapes as outlines in pixels, bottom first', () => {
    const { photo, ids } = twoSquares();
    // The layer's own step stands for what is on it.
    const { stepIds, outlines } = shapeOutlines(
      photo,
      [photo.steps[2].id, ids[0]],
      FRAME,
    );
    expect(stepIds).toEqual(ids);
    expect(outlines[0].path[0].points[0]).toEqual({ x: 100, y: 100 });
    expect(outlines[1].path[0].points).toHaveLength(4);
  });

  it('puts the combined path where the bottom one was, in its style, as one edit', () => {
    const { photo, ids } = twoSquares();
    const { stepIds, outlines } = shapeOutlines(photo, ids, FRAME);
    const path = combinePaths(lib, 'unite', outlines);
    const edit = replaceWithPath(photo, {
      stepIds,
      path,
      frame: FRAME,
      op: 'unite',
    });
    expect(edit?.label).toBe('Unite shapes');
    if (!edit) return;
    const after = settle(photo, edit);
    // The top layer, left with nothing on it, is gone too.
    expect(tools(after)).toEqual([BOARD_TOOL, 'layer:path']);
    expect(Object.keys(after.groups)).toHaveLength(1);
    const step = after.steps[1];
    expect(step.values.fill).toBe('#ff0000');
    expect(step.values.placement).toMatchObject({
      x: 0.1,
      y: 0.2,
      width: expect.closeTo(0.3, 3),
      height: expect.closeTo(0.4, 3),
      rotation: 0,
    });
    expect(after.selection).toEqual({ kind: 'step', stepId: edit.result });
  });

  it('subtracts the front one, leaving its bite out of the bottom one', () => {
    const { photo, ids } = twoSquares();
    const { stepIds, outlines } = shapeOutlines(photo, ids, FRAME);
    const path = combinePaths(lib, 'subtract', outlines);
    const edit = replaceWithPath(photo, {
      stepIds,
      path,
      frame: FRAME,
      op: 'subtract',
    });
    const values = edit?.steps.find((step) => step.id === edit.result)?.values;
    // The square keeps its box, with the circle's curve bitten out of it.
    expect(values?.placement).toMatchObject({
      x: 0.1,
      y: 0.2,
      width: expect.closeTo(0.2, 3),
      height: expect.closeTo(0.4, 3),
    });
    const [outline] = (values?.path ?? []) as PathData;
    expect(outline.points.some((point) => point.in || point.out)).toBe(true);
    // More than the square's four corners: where the bite begins and ends.
    expect(outline.points.length).toBeGreaterThan(4);
  });

  it('is nothing when nothing is left', () => {
    const { photo, ids } = twoSquares();
    expect(
      replaceWithPath(photo, {
        stepIds: ids,
        path: [],
        frame: FRAME,
        op: 'intersect',
      }),
    ).toBeNull();
  });

  it('leaves out lines, hidden and locked ones', () => {
    const { photo, ids } = twoSquares();
    const line = shape(photo, { shape: 'line' });
    expect(isCombinable(line.photo.steps.at(-1))).toBe(false);
    const locked = {
      ...line.photo,
      steps: line.photo.steps.map((step) =>
        step.id === ids[1] ? { ...step, locked: true } : step,
      ),
    };
    expect(shapeOutlines(locked, [...ids, line.id], FRAME).stepIds).toEqual([
      ids[0],
    ]);
  });
});

describe('compound paths', () => {
  it('makes one even-odd path of their outlines, the bottom one’s look, then releases it again', () => {
    const outer = shape(EMPTY, {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.1, width: 0.6, height: 0.6, rotation: 0 },
    });
    const inner = shape(outer.photo, {
      shape: 'ellipse',
      fill: '#0000ff',
      placement: { x: 0.3, y: 0.3, width: 0.2, height: 0.2, rotation: 0 },
    });
    const photo = inner.photo;
    expect(makeCompoundPath(photo, [outer.id], FRAME)).toBeNull();
    const edit = makeCompoundPath(photo, [outer.id, inner.id], FRAME);
    expect(edit?.label).toBe('Make compound path');
    if (!edit) return;
    const after = settle(photo, edit);
    const made = after.steps.find((step) => step.id === edit.result);
    expect(after.steps.filter((step) => step.toolId === 'layer:path')).toEqual([
      made,
    ]);
    expect(made?.values).toMatchObject({
      fill: '#ff0000',
      fillRule: 'evenodd',
    });
    const path = made?.values.path as PathData;
    expect(path).toHaveLength(2);
    // Nothing combined: the rectangle's four corners, the ellipse's curves.
    expect(path[0].points).toHaveLength(4);
    const box = made?.values.placement as { x: number; width: number };
    expect(box.x).toBeCloseTo(0.1);
    expect(box.width).toBeCloseTo(0.6);

    const released = releaseCompoundPath(after, edit.result, FRAME);
    expect(released?.label).toBe('Release compound path');
    if (!released) return;
    const back = settle(after, released);
    const pieces = back.steps.filter((step) => step.toolId === 'layer:path');
    expect(pieces.map((step) => step.id)).toEqual(released.result);
    expect(pieces.map((step) => step.values.fill)).toEqual([
      '#ff0000',
      '#ff0000',
    ]);
    const boxes = pieces.map(
      (step) => step.values.placement as { x: number; width: number },
    );
    expect(boxes[0].x).toBeCloseTo(0.1);
    expect(boxes[1].x).toBeCloseTo(0.3);
    expect(boxes[1].width).toBeCloseTo(0.2);
    expect(pieces[1].values.fillRule).toBe('nonzero');
    // One subpath has nothing to release.
    expect(releaseCompoundPath(back, pieces[0].id, FRAME)).toBeNull();
  });
});
