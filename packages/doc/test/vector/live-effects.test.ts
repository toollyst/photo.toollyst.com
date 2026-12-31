import {
  liveBoxOutline,
  type Paper,
  type PathData,
  type Placement,
  warpStyle,
} from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  convertToPath,
  editEffects,
  envelopeDistort,
  expandAppearance,
  type Flow,
  hasLiveOutline,
  isFlowProblem,
  makeWithTopObject,
  outlineStrokeFlow,
  type PhotoDocument,
  type PuppetPin,
  puppetWarp,
  reframeStep,
  takesEffects,
} from '../../src';
import { after, EMPTY, layered, tools } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const PATH_TOOL = 'layer:path';

const shape = (values: Record<string, unknown> = {}) =>
  layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.2, width: 0.4, height: 0.4, rotation: 10 },
      ...values,
    },
  });

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};

describe('a shape’s live effects', () => {
  it('are added, changed, moved, removed and cleared, one undo each', () => {
    const { photo, id } = shape();
    const added = editEffects(photo, id, {
      action: 'add',
      entry: { type: 'round', radius: 3 },
    });
    expect(added?.label).toBe('Add effect');
    let now = after(photo, added);
    now = after(
      now,
      editEffects(now, id, {
        action: 'add',
        entry: { type: 'transform', copies: 2, moveX: 5 },
        at: 1,
      }),
    );
    expect(stepOf(now, id).values.effects).toEqual([
      { type: 'round', radius: 3, corner: 'round', at: [] },
      {
        type: 'transform',
        scaleX: 100,
        scaleY: 100,
        moveX: 5,
        moveY: 0,
        rotate: 0,
        copies: 2,
        flipX: false,
        flipY: false,
      },
    ]);
    const changed = editEffects(now, id, {
      action: 'change',
      index: 0,
      entry: { radius: 4 },
    });
    // A value dragged: one undo.
    expect(changed).toMatchObject({ key: `effects:${id}:0`, live: true });
    now = after(now, changed);
    expect(stepOf(now, id).values.effects).toMatchObject([
      { type: 'round', radius: 4 },
      { type: 'transform' },
    ]);
    now = after(now, editEffects(now, id, { action: 'move', from: 0, to: 1 }));
    expect(
      (stepOf(now, id).values.effects as { type: string }[]).map(
        (each) => each.type,
      ),
    ).toEqual(['transform', 'round']);
    now = after(now, editEffects(now, id, { action: 'remove', index: 0 }));
    expect(stepOf(now, id).values.effects).toEqual([
      { type: 'round', radius: 4, corner: 'round', at: [] },
    ]);
    now = after(now, editEffects(now, id, { action: 'clear' }));
    expect(stepOf(now, id).values.effects).toEqual([]);
    expect(editEffects(now, id, { action: 'clear' })).toBeNull();
  });

  it('are a shape’s, a path’s and text’s', () => {
    const { photo, id } = shape();
    expect(takesEffects(stepOf(photo, id))).toBe(true);
    const text = layered(photo, 'layer:text');
    expect(takesEffects(stepOf(text.photo, text.id))).toBe(true);
    const twisted = after(
      text.photo,
      editEffects(text.photo, text.id, {
        action: 'add',
        entry: { type: 'twist' },
      }),
    );
    expect(
      (stepOf(twisted, text.id).values.effects as { type: string }[]).map(
        (effect) => effect.type,
      ),
    ).toEqual(['twist']);
    const fill = layered(photo, 'layer:fill');
    expect(takesEffects(stepOf(fill.photo, fill.id))).toBe(false);
  });

  it('keep their pixels when the canvas changes size', () => {
    const { photo, id } = shape({
      effects: [{ type: 'offset', amount: 2 }],
    });
    const moved = reframeStep(stepOf(photo, id), {
      from: { width: 1000, height: 500 },
      to: { width: 2000, height: 1000 },
      at: { x: 0, y: 0 },
    });
    expect(moved.values.effects).toEqual([
      { type: 'offset', amount: 1, join: 'miter', miterLimit: 4 },
    ]);
  });

  it('go with Convert to path, which then draws the same', () => {
    const { photo, id } = shape({
      effects: [{ type: 'pucker', amount: -40 }],
      warp: 'arc',
      warpBend: 30,
    });
    const edit = convertToPath(photo, id, FRAME);
    const step = stepOf(after(photo, edit), edit?.result as string);
    expect(step.values).toMatchObject({
      effects: [{ type: 'pucker', amount: -40 }],
      warp: 'arc',
      warpBend: 30,
    });
  });

  it('are drawn already in what Outline stroke makes', async () => {
    const { photo, id } = shape({
      strokeWidth: 1,
      join: 'miter',
      effects: [{ type: 'round', radius: 2 }],
    });
    const flow: Flow<string> = await outlineStrokeFlow(photo, id, {
      frame: FRAME,
      paper: async () => paper as unknown as Paper,
    });
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const edit = flow.make(photo, []);
    const made = stepOf(after(photo, edit), edit?.result as string);
    expect(made.values).toMatchObject({ effects: [], warp: 'none' });
    // The shape keeps its effects; the outline is drawn round its corners
    // (sharp ones would be straight lines meeting).
    expect(stepOf(after(photo, edit), id).values.effects).toHaveLength(1);
    expect(
      (made.values.path as PathData).flatMap((ring) => ring.points),
    ).toContainEqual(expect.objectContaining({ out: expect.anything() }));
  });
});

describe('an envelope', () => {
  it('is put on with a style, changed, and released', () => {
    const { photo, id } = shape();
    const edit = envelopeDistort(photo, id, { style: 'flag', bend: 40 });
    expect(edit).toMatchObject({ label: 'Envelope distort', live: true });
    let now = after(photo, edit);
    expect(stepOf(now, id).values).toMatchObject({
      warp: 'flag',
      warpBend: 40,
      warpHorizontal: 0,
      warpVertical: 0,
      warpAxis: 'horizontal',
    });
    expect(hasLiveOutline(stepOf(now, id))).toBe(true);
    expect(envelopeDistort(now, id, { style: 'flag', bend: 40 })).toBeNull();
    now = after(now, envelopeDistort(now, id, null));
    expect(stepOf(now, id).values.warp).toBe('none');
    expect(hasLiveOutline(stepOf(now, id))).toBe(false);
  });

  it('is put on with a mesh or four corners, on a shape, path or text', () => {
    const { photo, id } = shape();
    const mesh = warpStyle('bulge', 50);
    const now = after(photo, envelopeDistort(photo, id, { mesh }));
    expect(stepOf(now, id).values).toMatchObject({
      warp: 'mesh',
      warpMesh: mesh,
    });
    const text = layered(photo, 'layer:text');
    expect(
      stepOf(
        after(text.photo, envelopeDistort(text.photo, text.id, { mesh })),
        text.id,
      ).values.warp,
    ).toBe('mesh');
    const corners = [0.1, 0, 0.9, 0.1, 1, 1, 0, 0.9];
    const seen = after(photo, envelopeDistort(photo, id, { corners }));
    expect(stepOf(seen, id).values).toMatchObject({
      warp: 'perspective',
      warpMesh: {
        columns: 2,
        rows: 2,
        points: [0.1, 0, 0.9, 0.1, 0, 0.9, 1, 1],
      },
    });
    expect(
      envelopeDistort(photo, id, { corners: [0, 0, 1, 1, 1, 0, 0, 1] }),
    ).toBeNull();
    const bent = after(
      text.photo,
      envelopeDistort(text.photo, text.id, { style: 'arc', bend: 50 }),
    );
    expect(stepOf(bent, text.id).values).toMatchObject({
      warp: 'arc',
      warpBend: 50,
    });
  });
});

describe('Expand appearance', () => {
  it('bakes a shape’s effects into a path in its box, as one edit', () => {
    const { photo, id } = shape({
      strokeWidth: 1,
      stroke: '#0000ff',
      opacity: 70,
      effects: [{ type: 'round', radius: 4 }],
    });
    const edit = expandAppearance(photo, id, FRAME);
    expect(edit?.label).toBe('Expand appearance');
    const now = after(photo, edit);
    expect(tools(now)).toEqual([BOARD_TOOL, PATH_TOOL]);
    const [made] = edit?.result ?? [];
    const step = stepOf(now, made);
    expect(step.groupId).toBe(stepOf(photo, id).groupId);
    expect(step.values).toMatchObject({
      placement: { x: 0.1, y: 0.2, width: 0.4, height: 0.4, rotation: 10 },
      fill: '#ff0000',
      stroke: '#0000ff',
      strokeWidth: 1,
      opacity: 70,
      fillRule: 'nonzero',
      effects: [],
      warp: 'none',
    });
    // Four sides and four arcs.
    expect((step.values.path as PathData)[0].points).toHaveLength(8);
    expect(hasLiveOutline(step)).toBe(false);
    expect(expandAppearance(now, made, FRAME)).toBeNull();
  });

  it('makes a path of each copy, bottom first', () => {
    const { photo, id } = shape({
      effects: [{ type: 'transform', moveX: 10, copies: 2 }],
    });
    const edit = expandAppearance(photo, id, FRAME);
    const now = after(photo, edit);
    expect(tools(now)).toEqual([BOARD_TOOL, PATH_TOOL, PATH_TOOL, PATH_TOOL]);
    expect(edit?.result).toHaveLength(3);
    const boxes = (edit?.result ?? []).map(
      (made) => stepOf(now, made).values.placement as Placement,
    );
    // Each copy in a box of its own, 10% of the shorter side (50 px)
    // further along the shape's turned width, its rotation kept.
    const along = (k: 'x' | 'y', i: number) => boxes[i + 1][k] - boxes[i][k];
    for (const i of [0, 1]) {
      expect(along('x', i) * 1000).toBeCloseTo(50 * Math.cos(Math.PI / 18), 3);
      expect(along('y', i) * 500).toBeCloseTo(50 * Math.sin(Math.PI / 18), 3);
      expect(boxes[i + 1]).toMatchObject({ width: 0.4, rotation: 10 });
    }
    expect(now.selection).toEqual({
      kind: 'step',
      stepId: edit?.result?.[2],
    });
  });

  it('keeps a path’s own id, its envelope baked', () => {
    const { photo, id } = layered(EMPTY, 'layer:path', {
      values: { warp: 'arc', warpBend: 50 },
    });
    const edit = expandAppearance(photo, id, FRAME);
    expect(edit?.result).toEqual([id]);
    const step = stepOf(after(photo, edit), id);
    expect(step.values.warp).toBe('none');
    expect((step.values.path as PathData)[0].points.length).toBeGreaterThan(2);
  });

  it('does nothing when nothing is live, or nothing would be left', () => {
    expect(expandAppearance(shape().photo, shape().id, FRAME)).toBeNull();
    const gone = shape({ effects: [{ type: 'offset', amount: -25 }] });
    expect(expandAppearance(gone.photo, gone.id, FRAME)).toBeNull();
  });
});

describe('Make with Top Object', () => {
  const rect = (x: number, y: number, w: number, h: number) => ({
    shape: 'rect',
    fill: '#ff0000',
    placement: { x, y, width: w, height: h, rotation: 0 },
  });

  it('bends what is under the top shape into it, together, and the top one goes', () => {
    const left = layered(EMPTY, 'layer:shape', {
      values: rect(0.1, 0.1, 0.2, 0.4),
    });
    const right = layered(left.photo, 'layer:shape', {
      values: rect(0.3, 0.1, 0.2, 0.4),
    });
    const envelope = layered(right.photo, 'layer:shape', {
      values: { ...rect(0, 0, 1, 1), shape: 'ellipse' },
    });
    const edit = makeWithTopObject(envelope.photo, [
      left.id,
      right.id,
      envelope.id,
    ]);
    expect(edit).toMatchObject({
      label: 'Make with top object',
      result: [left.id, right.id],
    });
    const now = after(envelope.photo, edit);
    expect(now.steps.some((step) => step.id === envelope.id)).toBe(false);
    const bent = stepOf(now, left.id).values;
    expect(bent.warp).toBe('object');
    expect(hasLiveOutline(stepOf(now, left.id))).toBe(true);
    // The left one is the left half of the envelope's box.
    const within = bent.warpWithin as { points: number[] };
    within.points.forEach((n, i) => {
      expect(n).toBeCloseTo([0, 0, 0.5, 0, 0, 1, 0.5, 1][i], 5);
    });
    // The ellipse (the whole picture) in the envelope's box, 0.1–0.5 across.
    const xs = (bent.warpShape as PathData)[0].points.map((point) => point.x);
    expect(Math.min(...xs)).toBeCloseTo(-0.25, 3);
    expect(Math.max(...xs)).toBeCloseTo(2.25, 3);
    // Released, it is a plain rect again.
    const released = after(now, envelopeDistort(now, left.id, null));
    expect(hasLiveOutline(stepOf(released, left.id))).toBe(false);
  });

  it('needs a closed outline on top and something under it', () => {
    const one = layered(EMPTY, 'layer:shape', { values: rect(0, 0, 1, 1) });
    expect(makeWithTopObject(one.photo, [one.id])).toBeNull();
    const text = layered(one.photo, 'layer:text');
    // Text on top is no outline.
    expect(makeWithTopObject(text.photo, [one.id, text.id])).toBeNull();
  });
});

describe('Distort Appearance, expanded', () => {
  it('keeps the bent stroke as a filled path in its color, the outline unstroked', () => {
    const { photo, id } = shape({
      stroke: '#0000ff',
      strokeWidth: 2,
      warp: 'arc',
      warpBend: 50,
      warpAppearance: true,
    });
    const edit = expandAppearance(photo, id, FRAME);
    const made = edit?.result ?? [];
    expect(made).toHaveLength(2);
    const now = after(photo, edit);
    const [own, stroke] = made.map((each) => stepOf(now, each).values);
    expect(own.strokeWidth).toBe(0);
    expect(stroke).toMatchObject({
      fill: '#0000ff',
      fillRule: 'nonzero',
      strokeWidth: 0,
      warp: 'none',
    });
  });
});

describe('Puppet Warp on vectors', () => {
  /** An upright box: its middle left held, its middle right lifted. */
  const PINS: PuppetPin[] = [
    { from: [0.2, 0.5], to: [0.2, 0.5] },
    { from: [0.6, 0.5], to: [0.6, 0.3] },
  ];
  const upright = () =>
    shape({
      placement: { x: 0.2, y: 0.3, width: 0.4, height: 0.4, rotation: 0 },
    });

  it('bends shapes with pins put on the picture, in each one’s box, one undo', () => {
    const { photo, id } = upright();
    const other = layered(photo, 'layer:shape', {
      values: {
        shape: 'ellipse',
        placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
      },
    });
    const edit = puppetWarp(other.photo, [id, other.id], PINS, FRAME);
    expect(edit?.label).toBe('Puppet warp');
    expect(edit?.result).toEqual([id, other.id]);
    const done = after(other.photo, edit);
    const values = stepOf(done, id).values;
    expect(values.warp).toBe('puppet');
    expect(values.warpPuppet).toBe('rigid');
    // The pins in the box: its left and right edges' middles.
    expect(values.warpPins).toEqual([
      { erase: false, size: 1, points: [0, 0.5, 0, 0.5] },
      { erase: false, size: 1, points: [1, 0.5, 1, 0] },
    ]);
    // The other box holds the same pins in its own units.
    const pins = stepOf(done, other.id).values.warpPins as {
      points: number[];
    }[];
    expect(pins[1].points).toEqual([1, 0.5, 1, -0.5]);
    expect(hasLiveOutline(stepOf(done, id))).toBe(true);

    // Taken off.
    const off = after(done, puppetWarp(done, [id, other.id], null, FRAME));
    expect(stepOf(off, id).values.warp).toBe('none');
  });

  it('lifts the side the pin moves and keeps the held one', () => {
    const { photo, id } = upright();
    const done = after(photo, puppetWarp(photo, [id], PINS, FRAME));
    const step = stepOf(done, id);
    const pieces = liveBoxOutline(
      step.values,
      [
        {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 1, y: 0 },
            { x: 1, y: 1 },
            { x: 0, y: 1 },
          ],
        },
      ],
      { width: 400, height: 200 },
      FRAME,
    );
    const points = (pieces ?? []).flat().flatMap((piece) => piece.points);
    const rightTop = Math.min(
      ...points.filter((p) => p.x > 0.9).map((p) => p.y),
    );
    const leftTop = Math.min(
      ...points.filter((p) => p.x < 0.1).map((p) => p.y),
    );
    expect(rightTop).toBeLessThan(-0.3);
    expect(leftTop).toBeGreaterThan(-0.1);
  });

  it('keeps its pins in its box when the canvas changes size', () => {
    const { photo, id } = upright();
    const done = after(photo, puppetWarp(photo, [id], PINS, FRAME));
    const moved = reframeStep(stepOf(done, id), {
      from: { width: 1000, height: 500 },
      to: { width: 2000, height: 1000 },
      at: { x: 0, y: 0 },
    });
    expect(moved.values.warpPins).toEqual(stepOf(done, id).values.warpPins);
  });
});
