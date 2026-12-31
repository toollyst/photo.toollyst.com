import type { Placement, Size } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  alignSteps,
  type Edit,
  editStepProp,
  editStepProps,
  type Hold,
  holdLayers,
  insertStep,
  isTurned,
  lockLayers,
  mixedKeys,
  type PhotoDocument,
  paintingOf,
  paintLayers,
  paintStroke,
  placedBox,
  removeLayers,
  resetTransform,
  spreadOver,
  tiedWith,
  tieLayers,
  transformSteps,
  untieLayers,
  withinLocks,
  withLinked,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME: Size = { width: 1200, height: 800 };
const at = (x: number, y = 0.1): Placement => ({
  x,
  y,
  width: 0.1,
  height: 0.1,
  rotation: 0,
});

/** Things put on the photo, each on a layer of its own: their steps' ids. */
function laid(...things: [string, Record<string, unknown>][]) {
  let photo: PhotoDocument = EMPTY;
  const ids: string[] = [];
  for (const [toolId, values] of things) {
    photo = after(
      { ...photo, selection: { kind: 'output' } },
      addBoard(photo, {
        name: 'Thing',
        contents: [{ toolId, values }],
        others: [],
      }),
    );
    ids.push(
      photo.steps.filter((step) => step.toolId === toolId).at(-1)?.id ?? '',
    );
  }
  return { photo, ids };
}
const step = (photo: PhotoDocument, id: string) => {
  const found = photo.steps.find((each) => each.id === id);
  if (!found) throw new Error(`No step ${id}`);
  return found;
};
const values = (photo: PhotoDocument, id: string) => step(photo, id).values;
const boxOf = (photo: PhotoDocument, id: string) =>
  placedBox(step(photo, id))?.box;
const move = (photo: PhotoDocument, ids: string[], by = 0.2) =>
  transformSteps(photo, ids, {
    from: { x: 0, y: 0, width: 1, height: 1 },
    to: { x: by, y: 0, width: 1, height: 1 },
    size: FRAME,
  });
const held = (photo: PhotoDocument, id: string, hold: Hold) =>
  after(photo, holdLayers(photo, [id], hold));
const layerOf = (photo: PhotoDocument, id: string) =>
  step(photo, id).groupId as string;

describe('locks', () => {
  const shapes = () =>
    laid(
      ['layer:shape', { placement: at(0.1), fill: '#ff0000' }],
      ['layer:shape', { placement: at(0.4), fill: '#00ff00' }],
    );

  it('keeps where a layer is, whatever moves it, and lets the rest change', () => {
    const { photo, ids } = shapes();
    const [one, two] = ids;
    for (const id of [one, layerOf(photo, one)]) {
      const now = held(photo, id, 'place');
      expect(move(now, [one])).toBeNull();
      const both = after(now, move(now, ids));
      expect(boxOf(both, one)?.x).toBeCloseTo(0.1);
      expect(boxOf(both, two)?.x).toBeCloseTo(0.6);
      const set = editStepProp(now, one, 'layer.placement', at(0.8));
      expect(set && withinLocks(now, set).kept).toEqual({
        ids: [one],
        what: 'place',
      });
      expect(boxOf(after(now, set), one)?.x).toBeCloseTo(0.1);
      const lined = after(
        now,
        alignSteps(now, ids, 'right', { to: 'canvas', frame: FRAME }),
      );
      expect(boxOf(lined, one)?.x).toBeCloseTo(0.1);
      expect(boxOf(lined, two)?.x).toBeCloseTo(0.9);
      const red = after(now, editStepProp(now, one, 'layer.fill', '#123456'));
      expect(values(red, one).fill).toBe('#123456');
    }
  });

  it('keeps what is drawn on a layer, and lets it move, fade and be hidden', () => {
    const { photo, ids } = shapes();
    const [one] = ids;
    const board = layerOf(photo, one);
    const now = held(photo, board, 'content');
    const red = editStepProp(now, one, 'layer.fill', '#123456');
    expect(values(after(now, red), one).fill).toBe('#ff0000');
    expect(boxOf(after(now, move(now, [one])), one)?.x).toBeCloseTo(0.3);
    const faint = after(now, editStepProp(now, one, 'layer.opacity', 40));
    expect(values(faint, one).opacity).toBe(40);
    // Nothing more goes on it, nor off it.
    const more = insertStep(now, {
      toolId: 'layer:shape',
      index: now.steps.length,
      into: board,
      others: [],
    });
    expect(after(now, more).steps).toHaveLength(now.steps.length);
    const free = after(now, holdLayers(now, [board], 'content'));
    expect(free.groups[board].holds).toBeUndefined();
    expect(
      values(after(free, editStepProp(free, one, 'layer.fill', '#123456')), one)
        .fill,
    ).toBe('#123456');
  });

  it('keeps all of a layer locked whole, for an agent too, but for its order and its eye', () => {
    const { photo, ids } = shapes();
    const [one] = ids;
    const now = after(photo, lockLayers(photo, [one]));
    for (const [key, value] of [
      ['fill', '#123456'],
      ['opacity', 40],
      ['placement', at(0.8)],
    ] as const) {
      const made = after(now, editStepProp(now, one, `layer.${key}`, value));
      expect(values(made, one)[key]).toEqual(values(now, one)[key]);
    }
    expect(removeLayers(now, [one])).toBeNull();
  });

  it('has paint only where there is some, once what is clear is locked', () => {
    const stroke = {
      erase: false,
      size: 10,
      points: [0.2, 0.2, 0.6, 0.6],
      color: '#ff0000',
    };
    let photo = after(
      EMPTY,
      paintStroke(EMPTY, stroke, { name: 'Paint', others: [] }),
    );
    const paint = photo.steps.at(-1)?.id as string;
    photo = held(
      { ...photo, selection: { kind: 'step', stepId: paint } },
      paint,
      'clear',
    );
    const blue = { ...stroke, color: '#0000ff' };
    const over = after(
      photo,
      paintStroke(photo, blue, { name: 'Paint', others: [] }),
    );
    expect(values(over, paint).strokes).toMatchObject([
      { color: '#ff0000' },
      { color: '#0000ff', onPaint: true },
    ]);
    expect(
      paintStroke(photo, { ...stroke, erase: true }, { name: '', others: [] }),
    ).toBeNull();
  });

  it('puts paint on something else only where that draws', () => {
    const { photo, ids } = shapes();
    const [one] = ids;
    const now = held(
      { ...photo, selection: { kind: 'step', stepId: one } },
      one,
      'clear',
    );
    const made = after(
      now,
      paintStroke(
        now,
        { erase: false, size: 10, points: [0.1, 0.1, 0.9, 0.9] },
        { name: 'Paint', others: [] },
      ),
    );
    const masked = made.steps.filter(({ values }) => values.mask === 'layer');
    expect(masked).toHaveLength(1);
    expect([one, layerOf(made, one)]).toContain(masked[0].values.maskLayer);
  });
});

describe('linked layers', () => {
  it('go together, each in its own place in the order; one whose place is locked stays', () => {
    const { photo, ids } = laid(
      ['layer:shape', { placement: at(0.1) }],
      ['layer:shape', { placement: at(0.3) }],
      ['layer:shape', { placement: at(0.5) }],
    );
    const [one, two, three] = ids;
    const tied = after(photo, tieLayers(photo, [one, three]));
    expect(tied.steps.map(({ id }) => id)).toEqual(
      photo.steps.map(({ id }) => id),
    );
    const moved = after(tied, move(tied, [one], 0.05));
    expect(ids.map((id) => boxOf(moved, id)?.x)).toEqual([
      expect.closeTo(0.15),
      expect.closeTo(0.3),
      expect.closeTo(0.55),
    ]);
    const still = held(tied, three, 'place');
    expect(boxOf(after(still, move(still, [one])), three)?.x).toBeCloseTo(0.5);
    // One moved by its own box, or its numbers, takes the other with it.
    const alone = editStepProp(tied, one, 'layer.placement', {
      ...at(0.2, 0.3),
      width: 0.2,
      height: 0.2,
    });
    const both = after(tied, withLinked(tied, alone, FRAME));
    expect(boxOf(both, one)).toMatchObject({ x: 0.2, y: 0.3, width: 0.2 });
    expect(boxOf(both, three)?.x).toBeCloseTo(1);
    expect(boxOf(both, three)?.y).toBeCloseTo(0.3);
    expect(boxOf(both, three)?.width).toBeCloseTo(0.2);
    expect(boxOf(both, two)?.x).toBeCloseTo(0.3);
    // A third joins the two; and one let go leaves the others linked.
    const all = after(tied, tieLayers(tied, [two, three]));
    expect(tiedWith(all, [one])).toHaveLength(2);
    const less = after(all, untieLayers(all, [two]));
    expect(tiedWith(less, [one])).toHaveLength(1);
    const none = after(less, untieLayers(less, [one]));
    expect(tiedWith(none, [three])).toEqual([]);
    expect(tieLayers(all, ids)).toBeNull();
  });
});

describe('values of several', () => {
  it('changes on the others what was changed on one, but not what is their own', () => {
    const { photo, ids } = laid(
      ['layer:text', { text: 'One', position: 'free', placement: at(0.1) }],
      ['layer:text', { text: 'Second', position: 'free', placement: at(0.4) }],
      ['layer:shape', { placement: at(0.7), fill: '#00ff00' }],
    );
    const [one, two, three] = ids;
    const spread = (edit: Edit | null) =>
      after(photo, spreadOver(photo, edit, one, ids, FRAME));
    const bold = spread(
      editStepProps(photo, one, [
        ['layer.weight', 800],
        ['layer.color', '#112233'],
        ['layer.opacity', 50],
      ]),
    );
    for (const id of [one, two]) {
      expect(values(bold, id)).toMatchObject({
        weight: 800,
        color: '#112233',
        opacity: 50,
      });
    }
    expect(values(bold, two).text).toBe('Second');
    expect(values(bold, three)).toMatchObject({ fill: '#00ff00', opacity: 50 });
    expect(mixedKeys(step(photo, one), [step(photo, two)])).toEqual([]);
    const words = spread(editStepProp(photo, one, 'layer.text', 'Other'));
    expect(values(words, two).text).toBe('Second');
    const only = after(photo, editStepProp(photo, one, 'layer.weight', 800));
    expect(mixedKeys(step(only, one), [step(only, two)])).toEqual(['weight']);
  });

  it('fills things of any kind with one color', () => {
    const { photo, ids } = laid(
      ['layer:text', { text: 'One', color: '#000000' }],
      ['layer:shape', { placement: at(0.7), fill: '#00ff00', strokeWidth: 1 }],
      ['layer:adjust', {}],
    );
    expect(paintingOf(photo, ids, 'fill')).toEqual({
      value: '#000000',
      mixed: true,
      count: 2,
    });
    const blue = after(
      photo,
      paintLayers(photo, ids, 'fill', '#0000ff', FRAME),
    );
    expect(values(blue, ids[0]).color).toBe('#0000ff');
    expect(values(blue, ids[1]).fill).toBe('#0000ff');
    expect(paintingOf(blue, ids, 'fill')?.mixed).toBe(false);
  });
});

describe('a transform taken off', () => {
  it('stands things upright in their boxes, and a layer where it is drawn', () => {
    const { photo, ids } = laid([
      'layer:shape',
      { placement: { ...at(0.1), rotation: 30, flipX: true, skewX: 10 } },
    ]);
    expect(isTurned(photo, ids)).toBe(true);
    const flat = after(photo, resetTransform(photo, ids, FRAME));
    expect(boxOf(flat, ids[0])).toEqual(at(0.1));
    expect(resetTransform(flat, ids, FRAME)).toBeNull();
    const board = layerOf(flat, ids[0]);
    const own = flat.steps.find(
      ({ groupId, toolId }) => groupId === board && toolId === 'layer:board',
    )?.id as string;
    const bent = after(
      flat,
      editStepProp(flat, own, 'layer.placement', {
        ...at(0.3),
        width: 0.5,
      }),
    );
    expect(isTurned(bent, [board])).toBe(true);
    const back = after(bent, resetTransform(bent, [board], FRAME));
    expect(isTurned(back, [board])).toBe(false);
  });
});
