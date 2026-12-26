import type { Area, Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  BITMAP_TOOL,
  brushMargin,
  dropStroke,
  insertStep,
  marginOf,
  moveSource,
  type PaintKind,
  type PhotoDocument,
  paintRetouch,
  type RetouchAim,
  retouchOn,
  type Step,
  settle,
  strokeMargin,
  strokesPlace,
  takeBackFlow,
  takeBackPainted,
  thingsOver,
  toggleStep,
  USUAL_MARGIN,
  withMargin,
  withStrokeMargin,
} from '../src';
import { after, EMPTY } from './fixtures';

/* Strokes that heal, copy and dodge: which layer they go on, and going back to them (docs/build/items/S-30.md). */

const FRAME = { width: 3000, height: 2000 };
const seen = { frame: FRAME };

const dot = (x: number, y: number, more: Partial<Stroke> = {}): Stroke => ({
  erase: false,
  size: 2,
  points: [x, y],
  ...more,
});
const from = { x: 0.1, y: 0.1 };

function paint(
  photo: PhotoDocument,
  kind: PaintKind,
  stroke: Stroke,
  {
    aim = 'auto',
    within = null,
  }: { aim?: RetouchAim; within?: Area | null } = {},
) {
  const edit = paintRetouch(
    photo,
    { kind, stroke, on: retouchOn(photo, { aim }), within },
    seen,
    [],
  );
  if (!edit) throw new Error('nothing painted');
  return settle(photo, edit);
}

const tools = (photo: PhotoDocument) =>
  photo.steps.map(({ toolId }) => toolId.slice('layer:'.length));
const strokesOf = (step: Step) => step.values.strokes as Stroke[];
const free = (photo: PhotoDocument): PhotoDocument => ({
  ...photo,
  selection: { kind: 'output' },
});

/** An adjusted photo. */
const adjusted = free(
  after(
    EMPTY,
    insertStep(EMPTY, {
      toolId: 'layer:adjust',
      index: 0,
      values: {},
      others: [],
    }),
  ),
);

/** With a picture laid on it, on a layer of its own, selected. */
const laid = (placement = {}): PhotoDocument =>
  after(
    adjusted,
    addBoard(adjusted, {
      name: 'Product',
      contents: [
        {
          toolId: BITMAP_TOOL,
          values: {
            asset: 'a',
            placement: {
              x: 0.3,
              y: 0.3,
              width: 0.3,
              height: 0.3,
              rotation: 0,
              ...placement,
            },
          },
        },
      ],
      others: [],
    }),
  );

const square: Area = {
  parts: [
    {
      op: 'add',
      shape: {
        kind: 'rect',
        rect: { x: 0.2, y: 0.2, width: 0.2, height: 0.2 },
      },
    },
  ],
  feather: 0,
  invert: false,
};

describe('which layer a stroke goes on', () => {
  it('is under every correction, one layer for all of a tool, the selection as it was', () => {
    let photo = paint(adjusted, 'heal', dot(0.5, 0.5, { from }));
    photo = paint(photo, 'heal', dot(0.7, 0.7, { from }));
    expect(tools(photo)).toEqual(['heal', 'adjust']);
    expect(strokesOf(photo.steps[0])).toHaveLength(2);
    expect(photo.selection).toEqual({ kind: 'output' });
  });

  it('is a new one over another tool’s, in the order they were painted', () => {
    let photo = paint(adjusted, 'heal', dot(0.5, 0.5, { from }));
    photo = paint(photo, 'clone', dot(0.5, 0.5, { from }));
    photo = paint(photo, 'heal', dot(0.5, 0.5, { from }));
    expect(tools(photo)).toEqual(['heal', 'clone', 'heal', 'adjust']);
  });

  it('is a new one over one hidden, locked, seen through or blended', () => {
    const one = paint(adjusted, 'heal', dot(0.5, 0.5, { from }));
    const [step, ...rest] = one.steps;
    for (const change of [
      { enabled: false },
      { locked: true },
      { values: { ...step.values, opacity: 50 } },
      { values: { ...step.values, blend: 'screen' } },
    ]) {
      const photo = paint(
        { ...one, steps: [{ ...step, ...change }, ...rest] },
        'heal',
        dot(0.9, 0.9, { from }),
      );
      expect(tools(photo)).toEqual(['heal', 'heal', 'adjust']);
      expect(strokesOf(photo.steps[0])).toHaveLength(1);
    }
  });

  it('keeps how strongly it dodges by the stroke, on one layer', () => {
    let photo = adjusted;
    for (let i = 0; i < 30; i++) {
      photo = paint(
        photo,
        'dodge',
        dot(0.5, 0.5, {
          tone: i % 2 ? 'burn' : 'dodge',
          range: 'midtones',
          cover: 15 + i,
        }),
      );
    }
    expect(tools(photo)).toEqual(['dodge', 'adjust']);
    expect(photo.steps[0].values.exposure).toBe(100);
    expect(
      strokesOf(photo.steps[0])
        .map(({ tone }) => tone)
        .slice(0, 3),
    ).toEqual(['dodge', 'burn', 'dodge']);
    // One an agent made has a strength of its own: left as it is.
    const [step, ...rest] = photo.steps;
    const old = {
      ...photo,
      steps: [{ ...step, values: { ...step.values, exposure: 50 } }, ...rest],
    };
    expect(tools(paint(old, 'dodge', dot(0.5, 0.5)))).toEqual([
      'dodge',
      'dodge',
      'adjust',
    ]);
  });

  it('is kept inside the selection by its layer, and on a new one once that is another', () => {
    let photo = paint(adjusted, 'heal', dot(0.3, 0.3, { from }), {
      within: square,
    });
    photo = paint(photo, 'heal', dot(0.35, 0.35, { from }), { within: square });
    expect(tools(photo)).toEqual(['heal', 'adjust']);
    expect(photo.steps[0].values.mask).toBe('area');
    photo = paint(photo, 'heal', dot(0.8, 0.8, { from }));
    expect(tools(photo)).toEqual(['heal', 'heal', 'adjust']);
  });

  it('is on the picture selected, read alone, and that stays selected', () => {
    const photo = laid();
    const on = retouchOn(photo);
    expect(on).toMatchObject({ on: 'layer', name: 'Product' });
    let now = paint(photo, 'heal', dot(0.4, 0.4, { from: { x: 0.5, y: 0.5 } }));
    now = paint(now, 'heal', dot(0.45, 0.4, { from: { x: 0.5, y: 0.5 } }));
    expect(tools(now)).toEqual(['adjust', 'board', 'bitmap', 'heal']);
    const heal = now.steps[3];
    expect(heal.groupId).toBe(now.steps[2].groupId);
    expect(heal.values.sample).toBe('layer');
    expect(now.selection).toEqual(photo.selection);
    // Or on the photo, when that is asked for.
    expect(
      tools(paint(photo, 'heal', dot(0.9, 0.9), { aim: 'photo' }))[0],
    ).toBe('heal');
  });

  it('puts a picture on no layer on one of its own first', () => {
    const bare = after(
      adjusted,
      addLayer(
        adjusted,
        {
          toolId: BITMAP_TOOL,
          name: 'Pixels',
          values: {
            asset: 'a',
            placement: { x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0 },
          },
        },
        [],
      ),
    );
    expect(bare.steps.at(-1)?.groupId).toBeUndefined();
    const photo = paint(bare, 'clone', dot(0.2, 0.2, { from }));
    expect(tools(photo)).toEqual(['adjust', 'board', 'bitmap', 'clone']);
    expect(photo.steps[3].groupId).toBe(photo.steps[2].groupId);
  });

  it('is the photo with a title selected, and says why a picture can’t be painted on', () => {
    const text = after(
      adjusted,
      addLayer(adjusted, { toolId: 'layer:text', name: 'Title' }, []),
    );
    expect(retouchOn(text).on).toBe('photo');
    expect(retouchOn(text, { aim: 'top' }).on).toBe('top');
    const photo = laid();
    const at = photo.steps.findIndex(({ toolId }) => toolId === BITMAP_TOOL);
    expect(retouchOn(after(photo, toggleStep(photo, at))).held).toBe('hidden');
    const locked = {
      ...photo,
      steps: photo.steps.map((step, i) =>
        i === at ? { ...step, locked: true } : step,
      ),
    };
    expect(retouchOn(locked).held).toBe('locked');
    const corners = [0, 0, 1, 0.1, 1, 0.9, 0, 1];
    expect(retouchOn(laid({ corners })).held).toBe('bent');
    expect(
      paintRetouch(
        locked,
        { kind: 'heal', stroke: dot(0.4, 0.4), on: retouchOn(locked) },
        seen,
        [],
      ),
    ).toBeNull();
  });

  it('is over all that shows when asked for, or with no photo under it', () => {
    expect(
      tools(paint(laid(), 'clone', dot(0.5, 0.5, { from }), { aim: 'top' })),
    ).toEqual(['adjust', 'board', 'bitmap', 'clone']);
    const top = paint(laid(), 'clone', dot(0.5, 0.5, { from }), { aim: 'top' });
    expect(top.steps[3].groupId).toBeUndefined();
    expect(top.steps[3].values.sample).toBe('all');
    expect(retouchOn(EMPTY, { blank: true }).on).toBe('top');
  });

  it('is where the retouching layer picked is', () => {
    const photo = paint(adjusted, 'heal', dot(0.5, 0.5, { from }));
    const pick = (stepId: string, at = photo): PhotoDocument => ({
      ...at,
      selection: { kind: 'step', stepId },
    });
    expect(retouchOn(pick(photo.steps[0].id)).on).toBe('photo');
    const top = paint(laid(), 'heal', dot(0.8, 0.8, { from }), { aim: 'top' });
    expect(retouchOn(pick(top.steps[3].id, top)).on).toBe('top');
    const on = paint(laid(), 'heal', dot(0.4, 0.4, { from }));
    expect(retouchOn(pick(on.steps[3].id, on))).toMatchObject({
      on: 'layer',
      name: 'Product',
    });
  });
});

describe('going back to strokes', () => {
  it('takes back what one tool did, on every layer it is on, and no other’s', () => {
    let photo = paint(adjusted, 'heal', dot(0.5, 0.5, { from }));
    photo = paint(photo, 'clone', dot(0.5, 0.5, { from }));
    photo = paint(photo, 'heal', dot(0.5, 0.5, { from }), { within: square });
    const edit = takeBackPainted(
      photo,
      {
        kind: 'heal',
        stroke: dot(0.505, 0.5, { size: 1 }),
        on: retouchOn(photo),
      },
      FRAME,
    );
    const now = after(photo, edit);
    expect(edit?.result).toHaveLength(2);
    expect(now.steps.map((step) => strokesOf(step)?.length)).toEqual([
      2,
      1,
      2,
      undefined,
    ]);
    expect(strokesOf(now.steps[0])[1].erase).toBe(true);
    expect(
      takeBackPainted(
        photo,
        {
          kind: 'heal',
          stroke: dot(0.6, 0.5, { size: 1 }),
          on: retouchOn(photo),
        },
        FRAME,
      ),
    ).toBeNull();
  });

  it('takes a layer away with the last of it', async () => {
    const photo = paint(adjusted, 'heal', dot(0.5, 0.5, { from }));
    const back = (left: number) =>
      takeBackFlow(
        photo,
        {
          kind: 'heal',
          stroke: dot(0.5, 0.5, { size: 4 }),
          on: retouchOn(photo),
        },
        { frame: FRAME, areaShare: async () => left },
      );
    const gone = await back(0);
    if (!('make' in gone)) throw new Error('nothing');
    expect(tools(after(photo, gone.make(photo, [])))).toEqual(['adjust']);
    const some = await back(0.001);
    if (!('make' in some)) throw new Error('nothing');
    expect(tools(after(photo, some.make(photo, [])))).toEqual([
      'heal',
      'adjust',
    ]);
    // Or by its strokes, one at a time.
    const stepId = photo.steps[0].id;
    expect(
      tools(after(photo, dropStroke(photo, { stepId, index: 0 }))),
    ).toEqual(['adjust']);
  });

  it('moves what a stroke copies from, and remembers who put it there', () => {
    const photo = paint(adjusted, 'heal', dot(0.5, 0.5, { from, found: 1 }));
    const at = { stepId: photo.steps[0].id, index: 0 };
    const [hand] = strokesOf(
      after(photo, moveSource(photo, at, { from: { x: 0.2, y: 0.2 } }))
        .steps[0],
    );
    expect(hand.from).toEqual({ x: 0.2, y: 0.2 });
    expect(hand.found).toBeUndefined();
    const [next] = strokesOf(
      after(
        photo,
        moveSource(photo, at, { from: { x: 0.3, y: 0.2 }, found: 2 }),
      ).steps[0],
    );
    expect(next.found).toBe(2);
    expect(moveSource(photo, at, { from, found: 1 })).toBeNull();
  });
});

describe('the margin of what is painted', () => {
  it('is half the brush, no less than a sharp line needs, no more than a selection’s', () => {
    // On 24 MP (4000 px): 10, 20, 96 and 300 px brushes.
    const px = (n: number) => (n / 4000) * 100;
    const margins = [10, 20, 96, 300].map((size) =>
      Math.round((brushMargin(px(size)) * 4000) / 100),
    );
    expect(margins).toEqual([6, 10, 48, 48]);
  });

  it('is told back from the stroke as it is kept', () => {
    for (const size of [0.025, 0.25, 2.4, 40]) {
      const margin = brushMargin(size);
      const back = strokeMargin(
        withStrokeMargin(dot(0.5, 0.5, { size }), margin),
      );
      expect(back.size).toBeCloseTo(size, 6);
      expect(back.margin).toBeCloseTo(margin, 6);
    }
  });

  it('is changed for every hole of a layer, what was taken back left as it is', () => {
    const strokes = [
      withStrokeMargin(dot(0.2, 0.2, { size: 1 }), brushMargin(1)),
      dot(0.21, 0.2, { size: 0.5, erase: true }),
      withStrokeMargin(dot(0.7, 0.7, { size: 0.4 }), brushMargin(0.4)),
    ];
    const values = {
      mask: 'area',
      maskSelection: {
        parts: [{ op: 'add', shape: { kind: 'paint', strokes, over: true } }],
        feather: 0,
        invert: false,
      },
    };
    expect(marginOf(values)).toBe('brush');
    const wide = withMargin(values, USUAL_MARGIN);
    if (!wide) throw new Error('no margin');
    const now = { ...values, ...wide };
    expect(marginOf(now)).toBeCloseTo(USUAL_MARGIN, 6);
    const kept = (
      (now.maskSelection as Area).parts[0].shape as { strokes: Stroke[] }
    ).strokes;
    expect(kept[1]).toEqual(strokes[1]);
    expect(strokeMargin(kept[2]).size).toBeCloseTo(0.4, 6);
    const back = withMargin(now, 'brush');
    expect(marginOf({ ...now, ...back })).toBe('brush');
  });
});

describe('what is laid over a stroke’s place', () => {
  it('is what shows above where it goes: a title over the photo, not one put away', () => {
    const text = after(
      EMPTY,
      addLayer(
        EMPTY,
        {
          toolId: 'layer:shape',
          name: 'Box',
          values: {
            placement: { x: 0.2, y: 0.2, width: 0.2, height: 0.1, rotation: 0 },
          },
        },
        [],
      ),
    );
    const place = strokesPlace(text, retouchOn(text, { aim: 'photo' }));
    const [box, ...more] = thingsOver(text, place, seen);
    expect(more).toEqual([]);
    expect(box.x).toBeCloseTo(600, 0);
    expect(box.width).toBeCloseTo(600, 0);
    const top = strokesPlace(text, retouchOn(text, { aim: 'top' }));
    expect(thingsOver(text, top, seen)).toEqual([]);
    const hidden = after(text, toggleStep(text, text.steps.length - 1));
    expect(thingsOver(hidden, place, seen)).toEqual([]);
  });
});
