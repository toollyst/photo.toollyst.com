import type { Stroke } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  BITMAP_TOOL,
  type PhotoDocument,
  settle,
  transformSteps,
} from '../../src';
import { after, EMPTY } from '../fixtures';

/* What was retouched on a picture goes with it when it is moved, sized or turned. */

const FRAME = { width: 1000, height: 500 };
const BOX = { x: 0.2, y: 0.2, width: 0.4, height: 0.4, rotation: 0 };

const stroke: Stroke = {
  erase: false,
  size: 10,
  points: [0.3, 0.4, 0.4, 0.4],
  from: { x: 0.5, y: 0.4 },
};

/** A picture on its layer, with each of `steps` over it there. */
function retouched(
  steps: { toolId: string; values: Record<string, unknown> }[],
) {
  let photo: PhotoDocument = after(
    EMPTY,
    addBoard(EMPTY, {
      name: 'Pixels',
      contents: [
        { toolId: BITMAP_TOOL, values: { asset: 'a', placement: BOX } },
      ],
      others: [],
    }),
  );
  const picture = photo.steps.find(({ toolId }) => toolId === BITMAP_TOOL);
  if (!picture?.groupId) throw new Error('no picture on a layer');
  for (const step of steps) {
    const made = addLayer(photo, { ...step, name: '' }, []);
    if (!made) throw new Error('nothing made');
    photo = settle(photo, made);
  }
  return { photo, picture: picture.id, layer: picture.groupId };
}

const last = (photo: PhotoDocument) => {
  const step = photo.steps.at(-1);
  if (!step) throw new Error('no steps');
  return step;
};

/** Moved right by 0.1, then twice as large round the middle of its box, then a quarter turn. */
const MOVE = {
  from: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
  to: { x: 0.3, y: 0.2, width: 0.4, height: 0.4 },
  size: FRAME,
};

describe('retouching on a picture that is moved', () => {
  for (const kind of ['heal', 'clone', 'dodge']) {
    it.each(['picture', 'layer'] as const)(
      `${kind}: its strokes and where they take from go with it, moved by its %s`,
      (which) => {
        const made = retouched([
          { toolId: `layer:${kind}`, values: { strokes: [stroke] } },
        ]);
        const photo = after(
          made.photo,
          transformSteps(made.photo, [made[which]], MOVE),
        );
        const [moved] = last(photo).values.strokes as Stroke[];
        expect(moved.points).toEqual([0.4, 0.4, 0.5, 0.4]);
        expect(moved.from).toEqual({ x: 0.6, y: 0.4 });
        expect(moved.size).toBeCloseTo(10, 5);
      },
    );
  }

  it('is as large as the picture, and turned with it', () => {
    const made = retouched([
      { toolId: 'layer:heal', values: { strokes: [stroke] } },
    ]);
    const large = after(
      made.photo,
      transformSteps(made.photo, [made.picture], {
        ...MOVE,
        to: { x: 0, y: 0, width: 0.8, height: 0.8 },
      }),
    );
    const [grown] = last(large).values.strokes as Stroke[];
    expect(grown.points).toEqual([0.2, 0.4, 0.4, 0.4]);
    expect(grown.size).toBeCloseTo(20, 4);
    const turned = after(
      made.photo,
      transformSteps(made.photo, [made.picture], {
        ...MOVE,
        to: MOVE.from,
        rotation: 90,
      }),
    );
    // Round 0.4, 0.4: 100 px left of it is 100 px over it.
    const [round] = last(turned).values.strokes as Stroke[];
    expect(round.points[0]).toBeCloseTo(0.4, 5);
    expect(round.points[1]).toBeCloseTo(0.2, 5);
    expect(round.from?.x).toBeCloseTo(0.4, 5);
    expect(round.from?.y).toBeCloseTo(0.6, 5);
  });

  it('takes a patch’s place and how far it brings from along', () => {
    const made = retouched([
      {
        toolId: 'layer:patch',
        values: {
          mode: 'patch',
          byX: 20,
          byY: 0,
          mask: 'rect',
          maskArea: { x: 0.3, y: 0.3, width: 0.1, height: 0.1 },
        },
      },
    ]);
    const turned = last(
      after(
        made.photo,
        transformSteps(made.photo, [made.picture], {
          ...MOVE,
          to: { x: 0, y: 0, width: 0.8, height: 0.8 },
        }),
      ),
    ).values;
    expect(turned.byX).toBeCloseTo(40, 4);
    expect(turned.byY).toBeCloseTo(0, 4);
    expect(turned.maskArea).toEqual({
      x: 0.2,
      y: 0.2,
      width: 0.2,
      height: 0.2,
    });
    const quarter = last(
      after(
        made.photo,
        transformSteps(made.photo, [made.picture], {
          ...MOVE,
          to: MOVE.from,
          rotation: 90,
        }),
      ),
    ).values;
    expect(quarter.byX).toBeCloseTo(0, 4);
    expect(quarter.byY).toBeCloseTo(20, 4);
  });
});
