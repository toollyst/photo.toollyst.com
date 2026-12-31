import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  BITMAP_TOOL,
  eraseStrokes,
  type Hole,
  holesOf,
  insertStep,
  layerName,
  type PhotoDocument,
  paintRetouch,
  type RetouchAim,
  retouchOn,
  type Step,
  settle,
  stepHoles,
  toggleStep,
  withStrokeMargin,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/*
 * Which layer what is erased goes on (docs/build/items/S-30.md): a hole
 * done is never changed by one that comes after, nor is what is filled in
 * filled from what was taken away before.
 */

const FRAME = { width: 6000, height: 4000 };
const seen = { frame: FRAME };

/** A stroke over a box of pixels: straight down (or along) its middle, as wide as the box is narrow. */
function over(x: number, y: number, width: number, height: number): Stroke {
  const wide = Math.min(width, height);
  const points =
    width < height
      ? [x + width / 2, y + wide / 2, x + width / 2, y + height - wide / 2]
      : [x + wide / 2, y + height / 2, x + width - wide / 2, y + height / 2];
  return {
    erase: false,
    size: (100 * wide) / FRAME.height,
    points: points.map((n, i) => n / (i % 2 ? FRAME.height : FRAME.width)),
  };
}

type How = { aim?: RetouchAim; fill?: 'model' | 'texture'; margin?: number };

function erase(
  photo: PhotoDocument,
  strokes: Stroke[],
  { aim = 'auto', fill = 'model', margin = 0 }: How = {},
) {
  const edit = eraseStrokes(
    photo,
    {
      strokes: strokes.map((stroke) => withStrokeMargin(stroke, margin)),
      on: retouchOn(photo, { aim }),
      fill,
    },
    seen,
    [],
  );
  if (!edit) throw new Error('nothing erased');
  return settle(photo, edit);
}

const fills = (photo: PhotoDocument) =>
  photo.steps.filter(({ toolId }) => toolId === 'layer:inpaint');

/** The holes of each fill, from the bottom, as their boxes' left edges. */
const layout = (photo: PhotoDocument) =>
  photo.steps.map((step) =>
    step.toolId === 'layer:inpaint'
      ? holesOf(step, FRAME).map((hole) => Math.round(hole.box.x))
      : step.toolId.slice('layer:'.length),
  );

const strokesIn = (step: Step) => stepHoles(step)?.strokes.length ?? 0;
const boxOf = ({ box }: Hole) =>
  [box.x, box.y, box.width, box.height].map(Math.round);

describe('erasing apart from what is erased', () => {
  it('goes on the same layer, far apart', () => {
    let photo = erase(EMPTY, [over(1000, 1000, 100, 100)]);
    photo = erase(photo, [over(4000, 1000, 100, 100)]);
    photo = erase(photo, [over(4000, 3000, 100, 100)]);
    expect(layout(photo)).toEqual([[1000, 4000, 4000]]);
  });

  it('has a long thing filled in pieces, and a fill made before go on whole', () => {
    const photo = erase(EMPTY, [over(1000, 1000, 100, 100)]);
    expect(photo.steps[0].values.pieces).toBe(true);
    const { pieces: _, ...values } = photo.steps[0].values;
    const before = { ...photo, steps: [{ ...photo.steps[0], values }] };
    const wider = erase(before, [over(1050, 1000, 100, 100)]);
    const more = erase(wider, [over(4000, 3000, 100, 100)]);
    expect(layout(more)).toEqual([[1000, 4000]]);
    expect(more.steps[0].values.pieces).toBeFalsy();
  });

  it('goes on a layer over it, where a tall thing is filled from far to its side', () => {
    // 0.7 of its height away, more than the 0.6 the fill looks past it.
    const photo = erase(EMPTY, [over(3000, 1000, 200, 1600)]);
    const beside = erase(photo, [over(3200 + 650, 1700, 60, 60)]);
    expect(layout(beside)).toEqual([[3000], [3850]]);
    const apart = erase(photo, [over(5000, 1700, 60, 60)]);
    expect(layout(apart)).toEqual([[3000, 5000]]);
  });

  it('goes on a layer over it, where one at the edge of the photo is filled from farther in', () => {
    // At the bottom: its square is moved up by what would be under the photo.
    const photo = erase(EMPTY, [over(3000, 3400, 200, 600)]);
    expect(layout(erase(photo, [over(3050, 2700, 60, 60)]))).toEqual([
      [3000],
      [3050],
    ]);
  });

  it('goes on a layer over it, a large one near a small one that doesn’t reach it', () => {
    const photo = erase(EMPTY, [over(1000, 1000, 40, 40)]);
    // The small one looks 24 px past itself; the large one 300 px.
    expect(layout(erase(photo, [over(1200, 800, 500, 500)]))).toEqual([
      [1000],
      [1200],
    ]);
  });

  it('is always on a layer of its own filled from the texture round it', () => {
    const photo = erase(EMPTY, [over(1000, 1000, 100, 100)], {
      fill: 'texture',
    });
    expect(
      layout(erase(photo, [over(4000, 3000, 100, 100)], { fill: 'texture' })),
    ).toEqual([[1000], [4000]]);
  });

  it('is on a new layer over one that is hidden, locked, seen through or filled another way', () => {
    const one = erase(EMPTY, [over(1000, 1000, 100, 100)]);
    const [step] = one.steps;
    const far = [over(4000, 3000, 100, 100)];
    const changed = (change: Partial<Step>) => ({
      ...one,
      steps: [{ ...step, ...change }],
    });
    for (const photo of [
      changed({ enabled: false }),
      changed({ locked: true }),
      changed({ values: { ...step.values, opacity: 50 } }),
      changed({ values: { ...step.values, blend: 'multiply' } }),
    ]) {
      expect(fills(erase(photo, far)).map(strokesIn)).toEqual([1, 1]);
      // Nor is one of its holes made wider.
      const wider = erase(photo, [over(1080, 1000, 200, 100)]);
      expect(fills(wider).map(strokesIn)).toEqual([1, 1]);
      expect(fills(wider)[0].values).toEqual(photo.steps[0].values);
    }
    expect(fills(erase(one, far, { fill: 'texture' })).length).toBe(2);
  });
});

describe('erasing several at once', () => {
  it('keeps what the engine fills as one on one layer', () => {
    // A person and the bin right beside them.
    const photo = erase(EMPTY, [
      over(3000, 1000, 400, 1600),
      over(3500, 2200, 300, 400),
    ]);
    expect(layout(photo)).toEqual([[3000]]);
    expect(strokesIn(photo.steps[0])).toBe(2);
  });

  it.each(['the read one first', 'the read one last'])(
    'puts the one that is read under the one that reads it, %s',
    (order) => {
      // The person's square takes in the sign, not the other way round.
      const person = over(3000, 1000, 400, 1600);
      const sign = over(3400 + 700, 1200, 80, 80);
      const strokes =
        order === 'the read one last' ? [person, sign] : [sign, person];
      expect(layout(erase(EMPTY, strokes))).toEqual([[4100], [3000]]);
    },
  );
});

describe('making a hole wider', () => {
  it('fills it anew where it is, painted past its edge', () => {
    let photo = erase(EMPTY, [over(1000, 1000, 100, 400)]);
    photo = erase(photo, [over(4000, 3000, 100, 100)]);
    photo = erase(photo, [over(1000, 1350, 100, 400)]);
    expect(layout(photo)).toEqual([[1000, 4000]]);
    expect(boxOf(holesOf(photo.steps[0], FRAME)[0])).toEqual([
      1000, 1000, 100, 750,
    ]);
  });

  it('is what a thin line right beside a thin one does', () => {
    const thin = (x: number) => over(x, 1000, 10, 400);
    const photo = erase(EMPTY, [thin(1000)], { margin: 0.15 });
    const wider = erase(photo, [thin(1010)], { margin: 0.15 });
    expect(layout(wider).length).toBe(1);
    expect(strokesIn(wider.steps[0])).toBe(2);
  });

  it('puts two it touches together', () => {
    const photo = erase(EMPTY, [
      over(1000, 1000, 100, 100),
      over(2000, 1000, 100, 100),
    ]);
    expect(layout(photo)).toEqual([[1000, 2000]]);
    expect(layout(erase(photo, [over(1050, 1010, 1000, 80)]))).toEqual([
      [1000],
    ]);
  });

  it('takes all of it to a layer over what it comes to read', () => {
    // A sign erased first is out of the reach of the top half of a person.
    let photo = erase(EMPTY, [over(4700, 1200, 240, 240)]);
    photo = erase(photo, [over(3000, 800, 500, 800)]);
    expect(layout(photo)).toEqual([[4700, 3000]]);
    const [first] = photo.steps;
    photo = erase(photo, [over(3000, 1500, 500, 900)]);
    expect(layout(photo)).toEqual([[4700], [3000]]);
    expect(photo.steps[0].id).toBe(first.id);
    // Not half of it filled beside the other half: both strokes went.
    expect(fills(photo).map(strokesIn)).toEqual([1, 2]);
  });

  it('takes what was filled from it along, and leaves what was healed over that where it is', () => {
    // The top half of a person, the bin beside it filled from there, a spot
    // healed on the bin's place since.
    let photo = erase(EMPTY, [over(4600, 1200, 240, 240)]);
    photo = erase(photo, [over(3000, 800, 500, 800)]);
    photo = erase(photo, [over(3700, 1500, 300, 400)]);
    expect(layout(photo)).toEqual([[4600, 3000], [3700]]);
    const bin = photo.steps[1].id;
    const heal = paintRetouch(
      photo,
      {
        kind: 'heal',
        stroke: { ...over(3800, 1650, 40, 40), from: { x: 0.1, y: 0.1 } },
        on: retouchOn(photo),
      },
      seen,
      [],
    );
    photo = after(photo, heal);
    expect(layout(photo)).toEqual([[4600, 3000], [3700], 'heal']);
    // The rest of them: near enough to the bin that both are filled as one.
    photo = erase(photo, [over(3000, 1500, 500, 900)]);
    expect(layout(photo).at(-1)).toBe('heal');
    expect(layout(photo)[0]).toEqual([4600]);
    const over_ = fills(photo).slice(1);
    expect(over_.reduce((sum, step) => sum + strokesIn(step), 0)).toBe(3);
    expect(photo.steps.some(({ id }) => id === bin)).toBe(over_.length > 1);
  });

  it('leaves a hole where it is that something was copied from since', () => {
    let photo = erase(EMPTY, [over(4600, 1200, 240, 240)]);
    photo = erase(photo, [over(3000, 800, 500, 800)]);
    // The sky filled in over the person, stamped somewhere else; then a
    // hole over that, which the wider one comes to read.
    photo = after(
      photo,
      paintRetouch(
        photo,
        {
          kind: 'clone',
          stroke: {
            ...over(1000, 3000, 60, 60),
            from: { x: 3200 / FRAME.width, y: 1000 / FRAME.height },
          },
          on: retouchOn(photo),
        },
        seen,
        [],
      ),
    );
    photo = erase(photo, [over(4000, 2600, 100, 100)]);
    expect(layout(photo)).toEqual([[4600, 3000], 'clone', [4000]]);
    photo = erase(photo, [over(3000, 1500, 500, 900)]);
    // Only the new stroke went over: the stamp still shows what it copied.
    expect(layout(photo).slice(0, 2)).toEqual([[4600, 3000], 'clone']);
    expect(fills(photo).at(-1)).toBeDefined();
    expect(strokesIn(fills(photo).at(-1) as Step)).toBeGreaterThanOrEqual(1);
  });
});

/** The photo with a correction over it, and a person erased over that, as an agent did it: over all that shows. */
function erasedOnTop() {
  let photo = after(
    EMPTY,
    insertStep(EMPTY, {
      toolId: 'layer:adjust',
      index: 0,
      values: { exposure: 20 },
      others: [],
    }),
  );
  photo = { ...photo, selection: { kind: 'output' } };
  photo = erase(photo, [over(3000, 1000, 500, 1600)], { aim: 'top' });
  return { ...photo, selection: { kind: 'output' as const } };
}

/** A title over all of it, with its box where a caption is. */
const titled = (photo: PhotoDocument): PhotoDocument => ({
  ...after(
    photo,
    addLayer(
      photo,
      {
        toolId: 'layer:text',
        name: 'Title',
        values: {
          position: 'free',
          placement: { x: 0.5, y: 0.6, width: 0.2, height: 0.1, rotation: 0 },
        },
      },
      [],
    ),
  ),
  selection: { kind: 'output' },
});

describe('a stroke tangled with what was erased over it', () => {
  it('is on the photo, under what corrects it, when it is not', () => {
    const photo = erasedOnTop();
    expect(layout(photo)).toEqual(['adjust', [3000]]);
    expect(layout(erase(photo, [over(200, 200, 40, 40)]))).toEqual([
      [200],
      'adjust',
      [3000],
    ]);
  });

  it.each([
    ['on its place', over(3100, 1500, 100, 100)],
    ['filled from where it is', over(3600, 2200, 300, 300)],
    ['where it was filled from', over(4200, 1800, 40, 40)],
  ])('goes right over it %s, and under a title laid since', (_, stroke) => {
    const photo = titled(erasedOnTop());
    const now = erase(photo, [stroke]);
    const tools = now.steps.map(({ toolId }) => toolId);
    expect(tools.indexOf('layer:adjust')).toBe(0);
    expect(tools.lastIndexOf('layer:inpaint')).toBeLessThan(
      tools.indexOf('layer:text'),
    );
    expect(tools[1]).toBe('layer:inpaint');
    // The next one that isn't goes where it is aimed again.
    const next = erase(now, [over(200, 200, 40, 40)]);
    expect(next.steps[0].toolId).toBe('layer:inpaint');
  });

  it('heals, stamps and dodges there too', () => {
    const photo = erasedOnTop();
    const { width, height } = FRAME;
    const at = { x: 3200 / width, y: 1500 / height };
    const far = over(200, 3000, 40, 40);
    const paint = (kind: 'heal' | 'clone' | 'dodge', stroke: Stroke) =>
      after(
        photo,
        paintRetouch(photo, { kind, stroke, on: retouchOn(photo) }, seen, []),
      ).steps.map(({ toolId }) => toolId.slice(6));
    // A source on it, though the stroke is far from it.
    expect(paint('clone', { ...far, from: at })).toEqual([
      'adjust',
      'inpaint',
      'clone',
    ]);
    expect(paint('clone', { ...far, from: { x: 0.05, y: 0.1 } })).toEqual([
      'clone',
      'adjust',
      'inpaint',
    ]);
    // One that looks for its source where that is.
    expect(paint('heal', over(3600, 1500, 60, 60))[2]).toBe('heal');
    expect(paint('dodge', over(3100, 1500, 60, 60))[2]).toBe('dodge');
    expect(paint('dodge', far)[0]).toBe('dodge');
  });

  it('stays where it is aimed when over it would hide a title that was there first', () => {
    const photo = erase(
      titled(
        after(
          EMPTY,
          insertStep(EMPTY, {
            toolId: 'layer:adjust',
            index: 0,
            values: {},
            others: [],
          }),
        ),
      ),
      [over(3000, 1000, 500, 1600)],
      { aim: 'top' },
    );
    const free = { ...photo, selection: { kind: 'output' as const } };
    // On the title, and where the fill was made from.
    const crossing = erase(free, [over(3700, 2500, 100, 100)]);
    expect(crossing.steps[0].toolId).toBe('layer:inpaint');
    // What is all covered by the fill already hides nothing more.
    const covered = erase(free, [over(3050, 2450, 60, 60)]);
    expect(covered.steps[0].toolId).toBe('layer:adjust');
    expect(covered.steps.at(-1)?.toolId).toBe('layer:inpaint');
  });

  it('makes a hole of the photo wider where it is, though one over it reads there', () => {
    const base = erasedOnTop();
    let photo = erase(base, [over(1200, 1000, 100, 300)]);
    expect(layout(photo)).toEqual([[1200], 'adjust', [3000]]);
    photo = erase(photo, [over(1200, 1250, 700, 100)]);
    expect(layout(photo)).toEqual([[1200], 'adjust', [3000]]);
    expect(strokesIn(photo.steps[0])).toBe(2);
  });

  it('leaves the photo beside a picture with something erased on it to the photo', () => {
    // A scratch erased on a product laid on the photo.
    const laid = after(
      EMPTY,
      addBoard(EMPTY, {
        name: 'Product',
        contents: [
          {
            toolId: BITMAP_TOOL,
            values: {
              asset: 'a',
              placement: {
                x: 0.4,
                y: 0.3,
                width: 0.25,
                height: 0.4,
                rotation: 0,
              },
            },
          },
        ],
        others: [],
      }),
    );
    const photo = {
      ...erase(laid, [over(2700, 2000, 200, 200)]),
      selection: { kind: 'output' as const },
    };
    expect(photo.steps.at(-1)?.groupId).toBe(photo.steps[0].groupId);
    // Its square reaches the scratch, though what it is on does not.
    const now = erase(photo, [over(1900, 1700, 400, 700)]);
    expect(now.steps[0].toolId).toBe('layer:inpaint');
    expect(now.steps[0].groupId).toBeUndefined();
  });

  it('is not tangled with a hidden one', () => {
    const photo = erasedOnTop();
    const [, top] = photo.steps;
    const hidden = after(photo, toggleStep(photo, 1));
    expect(erase(hidden, [over(3100, 1500, 100, 100)]).steps[0].toolId).toBe(
      'layer:inpaint',
    );
    expect(layerName(photo, top)).toBeTruthy();
  });
});
