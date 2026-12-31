import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addLayer,
  bend,
  bendingLayer,
  insertStep,
  type PhotoDocument,
  paintRetouch,
  pinStroke,
  placedPins,
  resetStepValues,
  retouchOn,
  type StrokeKind,
  settle,
  strokeGoesOn,
  withoutPicture,
  withoutStayingMask,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/* The photo moved by hand: which layer strokes, pins and planes go on (docs/build/items/S-31.md). */

const FRAME = { width: 3000, height: 2000 };
const seen = { frame: FRAME };

const push = (x: number, y: number, more: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 5,
  points: [x, y, x + 0.01, y],
  mode: 'push',
  ...more,
});

function paint(
  photo: PhotoDocument,
  kind: StrokeKind,
  stroke: Stroke,
  more: { pinned?: boolean } = {},
) {
  const on = retouchOn(photo, {});
  const edit = paintRetouch(photo, { kind, stroke, on, ...more }, seen, []);
  if (!edit) throw new Error('nothing painted');
  return settle(photo, edit);
}

const tools = (photo: PhotoDocument) =>
  photo.steps.map(({ toolId }) => toolId.slice('layer:'.length));

const adjusted: PhotoDocument = {
  ...after(
    EMPTY,
    insertStep(EMPTY, {
      toolId: 'layer:adjust',
      index: 0,
      values: {},
      others: [],
    }),
  ),
  selection: { kind: 'output' },
};

describe('strokes that move the photo', () => {
  it('go under what corrects it, one after another on one layer, drawn as finely as it is done now', () => {
    let photo = paint(adjusted, 'liquify', push(0.5, 0.5));
    photo = paint(photo, 'liquify', push(0.2, 0.2, { mode: 'freeze' }));
    expect(tools(photo)).toEqual(['liquify', 'adjust']);
    const [step] = photo.steps;
    expect(step.values).toMatchObject({ sharp: true, pinned: true });
    expect(step.values.strokes).toHaveLength(2);
    expect(photo.selection).toEqual(adjusted.selection);
  });

  it('go on another where the edges aren’t held, or the layer is one drawn as it was', () => {
    let photo = paint(adjusted, 'liquify', push(0.5, 0.5));
    photo = paint(photo, 'liquify', push(0.2, 0.2), { pinned: false });
    expect(tools(photo)).toEqual(['liquify', 'liquify', 'adjust']);
    const old: PhotoDocument = {
      ...adjusted,
      steps: [
        {
          id: 'old',
          toolId: 'layer:liquify',
          values: { strokes: [push(0.4, 0.4)] },
          enabled: true,
        },
        ...adjusted.steps,
      ],
    };
    const more = paint(old, 'liquify', push(0.5, 0.5));
    expect(tools(more)).toEqual(['liquify', 'liquify', 'adjust']);
    expect(more.steps[0]).toEqual(old.steps[0]);
  });

  it('what is healed where the photo was moved goes over that', () => {
    const moved = paint(adjusted, 'liquify', push(0.5, 0.5));
    const heal = (x: number): Stroke => ({
      erase: false,
      size: 2,
      points: [x, 0.5],
      from: { x: 0.8, y: 0.8 },
    });
    expect(tools(paint(moved, 'heal', heal(0.5)))).toEqual([
      'liquify',
      'heal',
      'adjust',
    ]);
    // Under a title over it, still.
    const healed = paint(adjusted, 'heal', heal(0.5));
    const again = paint(healed, 'liquify', push(0.5, 0.5));
    expect(tools(paint(again, 'heal', heal(0.505)))).toEqual([
      'heal',
      'liquify',
      'heal',
      'adjust',
    ]);
  });

  it('a new layer starts as it is done now, and goes back to that; one made before stays as it was', () => {
    const edit = addLayer(
      EMPTY,
      { toolId: 'layer:liquify', name: 'Liquify', values: {} },
      [],
    );
    if (!edit) throw new Error('no layer');
    const [step] = after(EMPTY, edit).steps;
    expect(step.values).toMatchObject({ sharp: true, pinned: true });
    const loose = {
      ...EMPTY,
      steps: [{ ...step, values: { ...step.values, pinned: false } }],
    };
    const back = resetStepValues(loose, step.id, { keys: ['pinned'] });
    expect(back && after(loose, back).steps[0].values.pinned).toBe(true);
  });
});

describe('pins and planes', () => {
  const pin = (x: number, y: number, to = { x, y }, turn = 0) => ({
    from: { x, y },
    to,
    turn,
  });

  it('a pin is kept as points, and read back as it was put', () => {
    const pins = [
      pin(0.2, 0.3),
      pin(0.5, 0.5, { x: 0.6, y: 0.55 }),
      pin(0.7, 0.4, { x: 0.7, y: 0.4 }, -95),
      pin(0.1, 0.9, { x: 0.2, y: 0.8 }, 179),
    ];
    const strokes = pins.map((each) => pinStroke(each, FRAME));
    expect(strokes.map(({ points }) => points.length)).toEqual([2, 4, 8, 8]);
    for (const [i, back] of placedPins(strokes, FRAME).entries()) {
      expect(back.from).toEqual(pins[i].from);
      expect(back.to).toEqual(pins[i].to);
      expect(back.turn).toBeCloseTo(pins[i].turn, 1);
    }
  });

  it('makes a layer over what was retouched, goes on with it, and takes it away with the last pin', () => {
    const healed = paint(adjusted, 'heal', {
      erase: false,
      size: 2,
      points: [0.5, 0.5],
      from: { x: 0.8, y: 0.8 },
    });
    const put = (photo: PhotoDocument, pins: ReturnType<typeof pin>[]) => {
      const edit = bend(
        photo,
        {
          kind: 'puppet',
          on: retouchOn(photo, {}),
          values: { pins: pins.map((each) => pinStroke(each, FRAME)) },
          label: 'Pin',
        },
        seen,
        [],
      );
      return edit && { photo: settle(photo, edit), id: edit.result };
    };
    const one = put(healed, [pin(0.2, 0.2)]);
    if (!one) throw new Error('no pin');
    expect(tools(one.photo)).toEqual(['heal', 'puppet', 'adjust']);
    expect(one.photo.steps[1].values.sharp).toBe(true);
    const two = put(one.photo, [
      pin(0.2, 0.2),
      pin(0.5, 0.5, { x: 0.6, y: 0.5 }),
    ]);
    expect(two?.id).toBe(one.id);
    expect(tools(two?.photo ?? EMPTY)).toEqual(['heal', 'puppet', 'adjust']);
    expect(
      bendingLayer(two?.photo ?? EMPTY, 'puppet', retouchOn(EMPTY, {}))?.id,
    ).toBe(one.id);
    const none = put(two?.photo ?? EMPTY, []);
    expect(none?.id).toBeNull();
    expect(tools(none?.photo ?? EMPTY)).toEqual(['heal', 'adjust']);
    expect(put(healed, [])).toBeNull();
  });
});

describe('what a tool that bends has in hand', () => {
  const painting = (photo: PhotoDocument, stroke: Stroke, pinned?: boolean) =>
    strokeGoesOn(
      photo,
      { kind: 'liquify', stroke, on: retouchOn(photo, {}), pinned },
      seen,
    )?.id;

  it('is the layer the next stroke goes on, told before it is painted', () => {
    expect(painting(adjusted, push(0.5, 0.5))).toBeUndefined();
    const once = paint(adjusted, 'liquify', push(0.5, 0.5));
    const id = painting(once, push(0.2, 0.2));
    expect(id).toBeDefined();
    const twice = paint(once, 'liquify', push(0.2, 0.2));
    expect(tools(twice)).toEqual(tools(once));
    expect(twice.steps.find((step) => step.id === id)?.values.strokes).toEqual([
      push(0.5, 0.5),
      push(0.2, 0.2),
    ]);
    // Edges held another way: a layer of its own.
    expect(painting(once, push(0.2, 0.2), false)).toBeUndefined();
  });

  it('is on the photo without the picture it bends alone, and what is on that', () => {
    const add = (photo: PhotoDocument, kind: string) => {
      const edit = addLayer(photo, { toolId: `layer:${kind}`, name: kind }, []);
      if (!edit) throw new Error('nothing added');
      return settle(photo, edit);
    };
    const two = add(add(adjusted, 'bitmap'), 'bitmap');
    const picture = two.steps.findLast((s) => s.toolId === 'layer:bitmap');
    const bent = paint(two, 'liquify', push(0.5, 0.5));
    const left = withoutPicture(bent, picture?.id ?? '');
    expect(tools({ ...bent, ...left })).toEqual(['adjust', 'board', 'bitmap']);
    // The same told by the layer it is on, as a tool has it.
    const layer = bent.steps.find(({ id }) => id === picture?.id)?.groupId;
    const on = withoutPicture(bent, layer ?? '');
    expect(on.steps).toEqual(left.steps);
  });

  it('has the picture whole where its mask isn’t its own: that stays as it bends', () => {
    const masked = (values: Record<string, unknown>): PhotoDocument => ({
      ...EMPTY,
      groups: { a: { id: 'a', name: 'Layer 1', enabled: true, board: true } },
      steps: [
        {
          id: 'own',
          toolId: 'layer:board',
          enabled: true,
          groupId: 'a',
          overrides: {},
          values,
        },
        {
          id: 'picture',
          toolId: 'layer:bitmap',
          enabled: true,
          groupId: 'a',
          overrides: {},
          values: {},
        },
      ],
    });
    const clipped = masked({ mask: 'layer', maskLayer: 'under' });
    const [own] = withoutStayingMask(clipped, 'a')?.steps ?? [];
    expect(own?.values.mask).toBe('none');
    expect(withoutStayingMask(clipped, 'picture')?.steps).toHaveLength(2);
    // Its own, or none at all.
    expect(withoutStayingMask(masked({ mask: 'rect' }), 'a')).toBeNull();
    expect(withoutStayingMask(masked({}), 'a')).toBeNull();
  });
});
