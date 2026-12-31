import type { Paper, TextOutline } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  appearanceOf,
  appearanceRows,
  convertTextToPath,
  editAppearance,
  type Flow,
  featuresFor,
  isFlowProblem,
  moveAppearanceRow,
  outlineStrokeFlow,
  type PhotoDocument,
  pathfinderFlow,
  recolorSteps,
  reframeStep,
  settle,
  takesAppearance,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };
const ports = { frame: FRAME, paper: async () => paper as unknown as Paper };

const shape = (
  photo: PhotoDocument,
  values: Record<string, unknown> = {},
  x = 0.1,
) =>
  layered(photo, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x, y: 0.2, width: 0.2, height: 0.4, rotation: 0 },
      ...values,
    },
  });

const valuesOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values ?? {};

async function done<R>(flow: Promise<Flow<R>>, photo: PhotoDocument) {
  const got = await flow;
  if (isFlowProblem(got)) throw new Error(got.problem);
  const edit = got.make(photo, []);
  return { photo: after(photo, edit), result: edit?.result as R };
}

describe('editAppearance', () => {
  it('adds fills and strokes at the top, as they are kept', () => {
    const { photo, id } = shape(EMPTY);
    expect(appearanceOf(photo, id)).toEqual([]);
    const stroke = editAppearance(photo, id, {
      action: 'add',
      entry: { type: 'stroke', color: '#00FF00', width: 3 },
    });
    expect(stroke?.label).toBe('Add to appearance');
    expect(stroke?.result).toBe(0);
    const one = after(photo, stroke);
    const fill = editAppearance(one, id, {
      action: 'add',
      entry: { type: 'fill', behind: true },
    });
    const two = after(one, fill);
    expect(valuesOf(two, id).appearance).toEqual([
      { type: 'fill', behind: true },
      { type: 'stroke', color: '#00ff00', width: 3 },
    ]);
    // Read back with every value said.
    expect(appearanceOf(two, id)?.[1]).toMatchObject({
      type: 'stroke',
      width: 3,
      opacity: 100,
      cap: 'round',
    });
    // Anywhere in the list.
    const third = after(
      two,
      editAppearance(two, id, {
        action: 'add',
        entry: { type: 'stroke', width: 5 },
        at: 9,
      }),
    );
    expect(appearanceOf(third, id)?.map((entry) => entry.width)).toEqual([
      1, 3, 5,
    ]);
  });

  it('changes an entry’s values, merging a drag into one undo, keeping its type', () => {
    const { photo, id } = shape(EMPTY, {
      appearance: [{ type: 'stroke', width: 2 }],
    });
    const edit = editAppearance(photo, id, {
      action: 'change',
      index: 0,
      entry: { type: 'fill', opacity: 40, blend: 'multiply' },
    });
    expect(edit).toMatchObject({ key: `appearance:${id}:0`, live: true });
    expect(valuesOf(after(photo, edit), id).appearance).toEqual([
      { type: 'stroke', width: 2, opacity: 40, blend: 'multiply' },
    ]);
    // No change, no edit.
    expect(
      editAppearance(photo, id, {
        action: 'change',
        index: 0,
        entry: { width: 2 },
      }),
    ).toBeNull();
    expect(
      editAppearance(photo, id, { action: 'change', index: 3, entry: {} }),
    ).toBeNull();
  });

  it('duplicates, moves, removes and clears', () => {
    const { photo, id } = shape(EMPTY, {
      appearance: [
        { type: 'stroke', color: '#000001' },
        { type: 'fill', color: '#000002' },
      ],
    });
    const colors = (doc: PhotoDocument) =>
      appearanceOf(doc, id)?.map((entry) => entry.color);
    const copied = after(
      photo,
      editAppearance(photo, id, { action: 'duplicate', index: 1 }),
    );
    expect(colors(copied)).toEqual(['#000001', '#000002', '#000002']);
    const moved = after(
      photo,
      editAppearance(photo, id, { action: 'move', from: 0, to: 1 }),
    );
    expect(colors(moved)).toEqual(['#000002', '#000001']);
    const removed = after(
      photo,
      editAppearance(photo, id, { action: 'remove', index: 0 }),
    );
    expect(colors(removed)).toEqual(['#000002']);
    const cleared = editAppearance(photo, id, { action: 'clear' });
    expect(cleared?.result).toBe(-1);
    expect(colors(after(photo, cleared))).toEqual([]);
    expect(
      editAppearance(after(photo, cleared), id, { action: 'clear' }),
    ).toBeNull();
    expect(
      editAppearance(photo, id, { action: 'move', from: 0, to: 0 }),
    ).toBeNull();
  });

  it('works on text and paths, not on what has no appearance', () => {
    const text = layered(EMPTY, 'layer:text', { values: { text: 'Hi' } });
    expect(takesAppearance(text.photo.steps[1])).toBe(true);
    expect(
      editAppearance(text.photo, text.id, {
        action: 'add',
        entry: { type: 'stroke', width: 20 },
      }),
    ).not.toBeNull();
    const tone = layered(EMPTY, 'layer:adjust');
    expect(appearanceOf(tone.photo, tone.id)).toBeNull();
    expect(
      editAppearance(tone.photo, tone.id, {
        action: 'add',
        entry: { type: 'fill' },
      }),
    ).toBeNull();
  });

  it('is a feature of a shape or text that is selected', () => {
    const { photo, id } = shape(EMPTY);
    const picked = {
      ...photo,
      selection: { kind: 'step' as const, stepId: id },
    };
    expect(featuresFor(picked).map((feature) => feature.id)).toContain(
      'appearance',
    );
    const tone = layered(EMPTY, 'layer:adjust');
    const other = {
      ...tone.photo,
      selection: { kind: 'step' as const, stepId: tone.id },
    };
    expect(featuresFor(other).map((feature) => feature.id)).not.toContain(
      'appearance',
    );
  });
});

describe('appearance through other edits', () => {
  it('keeps its widths in pixels when the canvas changes size', () => {
    const { photo, id } = shape(EMPTY, {
      appearance: [{ type: 'stroke', width: 4, x: 2, dashes: [2, 1] }],
    });
    const step = photo.steps.find((each) => each.id === id);
    if (!step) throw new Error('no shape');
    const moved = reframeStep(step, {
      from: { width: 1000, height: 500 },
      to: { width: 2000, height: 1000 },
      at: { x: 0, y: 0 },
    });
    expect(moved.values.appearance).toEqual([
      { type: 'stroke', width: 2, x: 1, dashes: [1, 0.5] },
    ]);
  });

  it('is recolored with the rest', () => {
    const { photo, id } = shape(EMPTY, {
      appearance: [
        {
          type: 'fill',
          paint: 'linear',
          color: '#ff0000',
          end: '#ff0000',
          stops: [{ at: 50, color: '#ff0000' }],
        },
      ],
    });
    const map = [{ from: '#ff0000', to: '#00ff00' }];
    const done = after(photo, recolorSteps(photo, [id], { map }));
    expect(valuesOf(done, id).appearance).toEqual([
      {
        type: 'fill',
        paint: 'linear',
        color: '#00ff00',
        end: '#00ff00',
        stops: [{ at: 50, color: '#00ff00' }],
      },
    ]);
  });

  it('stays on a shape whose outline is outlined, not on the outline made', async () => {
    const one = shape(EMPTY, {
      fill: 'transparent',
      strokeWidth: 2,
      appearance: [{ type: 'stroke', width: 5, behind: true }],
    });
    const made = await done(
      outlineStrokeFlow(one.photo, one.id, ports),
      one.photo,
    );
    // Not filled, but it keeps its appearance: it stays, without its outline.
    expect(valuesOf(made.photo, one.id)).toMatchObject({
      strokeWidth: 0,
      appearance: [{ type: 'stroke', width: 5, behind: true }],
    });
    expect(valuesOf(made.photo, made.result).appearance).toEqual([]);
  });

  it('loses its strokes where the Pathfinder takes outlines away', async () => {
    const red = shape(EMPTY, {
      appearance: [
        { type: 'stroke', width: 3 },
        { type: 'fill', x: 1 },
      ],
    });
    const blue = shape(red.photo, { fill: '#0000ff' }, 0.2);
    const trimmed = await done(
      pathfinderFlow(blue.photo, [red.id, blue.id], 'trim', ports),
      blue.photo,
    );
    expect(valuesOf(trimmed.photo, trimmed.result[0]).appearance).toEqual([
      { type: 'fill', x: 1 },
    ]);
    const divided = await done(
      pathfinderFlow(blue.photo, [red.id, blue.id], 'divide', ports),
      blue.photo,
    );
    expect(valuesOf(divided.photo, divided.result[0]).appearance).toHaveLength(
      2,
    );
  });

  it('goes with text into its shapes, from font sizes to the shorter side', () => {
    const { photo, id } = layered(EMPTY, 'layer:text', {
      values: {
        text: 'Hi',
        appearance: [
          { type: 'stroke', width: 20, align: 'outside', x: 10 },
          { type: 'fill', color: '#ff0000', behind: true },
        ],
      },
    });
    const outline: TextOutline = {
      cx: 500,
      cy: 250,
      angle: 0,
      px: 50,
      path: [
        {
          closed: true,
          points: [
            { x: 0, y: 0 },
            { x: 20, y: 0 },
            { x: 20, y: 20 },
          ],
        },
      ],
      background: null,
    };
    const edit = convertTextToPath(photo, id, outline, FRAME);
    if (!edit) throw new Error('not converted');
    const path = settle(photo, edit).steps.find(
      (step) => step.id === edit.result,
    );
    // 20% of 50 px is 10 px: 2% of the 500 px shorter side.
    expect(path?.values.appearance).toEqual([
      { type: 'stroke', width: 2, x: 1 },
      { type: 'fill', color: '#ff0000', behind: true },
    ]);
  });
});

describe('moveAppearanceRow', () => {
  const entries = [
    { type: 'stroke', color: '#00aa00' },
    { type: 'fill', color: '#0000aa', behind: true },
    { type: 'fill', color: '#aa0000' },
  ];
  /** What is drawn, the top one first. */
  const drawn = (photo: PhotoDocument, id: string) => {
    const list = appearanceOf(photo, id) ?? [];
    return appearanceRows(list).map((row) =>
      row === 'own' ? row : list[row].color,
    );
  };

  it('moves an entry over and under the shape’s own look, as the rows show it', () => {
    const { photo, id } = shape(EMPTY, { appearance: entries });
    expect(drawn(photo, id)).toEqual(['#00aa00', '#aa0000', 'own', '#0000aa']);
    const under = moveAppearanceRow(photo, id, 0, 3);
    expect(under?.label).toBe('Move in appearance');
    const one = after(photo, under);
    expect(drawn(one, id)).toEqual(['#aa0000', 'own', '#0000aa', '#00aa00']);
    expect(appearanceOf(one, id)?.[under?.result ?? -1].color).toBe('#00aa00');
    const over = moveAppearanceRow(one, id, 2, 0);
    const two = after(one, over);
    expect(drawn(two, id)).toEqual(['#0000aa', '#aa0000', 'own', '#00aa00']);
    expect(over?.result).toBe(0);
    const beside = moveAppearanceRow(two, id, 0, 1);
    expect(drawn(after(two, beside), id)).toEqual([
      '#aa0000',
      '#0000aa',
      'own',
      '#00aa00',
    ]);
    expect(beside?.result).toBe(1);
  });

  it('moves the shape’s own look too, and nothing where there is no such row', () => {
    const { photo, id } = shape(EMPTY, { appearance: entries });
    const top = moveAppearanceRow(photo, id, 2, 0);
    expect(top?.result).toBe(-1);
    expect(drawn(after(photo, top), id)).toEqual([
      'own',
      '#00aa00',
      '#aa0000',
      '#0000aa',
    ]);
    expect(moveAppearanceRow(photo, id, 0, 4)).toBeNull();
    expect(moveAppearanceRow(photo, id, 1, 1)).toBeNull();
    expect(moveAppearanceRow(EMPTY, 'none', 0, 1)).toBeNull();
  });
});
