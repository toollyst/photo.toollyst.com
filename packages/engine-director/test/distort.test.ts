import { cornersOnImage, type Placement, warpStyle } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  addLiquifyStrokes,
  distortStep,
  type Edit,
  flipSteps,
  isBendable,
  type PhotoDocument,
  placedBox,
  settle,
  skewSteps,
  transformSteps,
  warpStep,
} from '../src';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const FRAME = { width: 1000, height: 500 };

const after = <R>(photo: PhotoDocument, edit: Edit<R> | null) => {
  if (!edit) throw new Error('nothing to do');
  return settle(photo, edit);
};

/** An element on a layer of its own, with the box given. */
function placed(photo: PhotoDocument, toolId: string, placement: Placement) {
  return after(
    { ...photo, selection: { kind: 'output' } },
    addBoard(photo, {
      name: 'Item',
      contents: [{ toolId, values: { placement } }],
      others: [],
    }),
  );
}

const box = (x: number, y = 0.2, size = 0.2): Placement => ({
  x,
  y,
  width: size,
  height: size,
  rotation: 0,
});

const idOf = (photo: PhotoDocument, toolId: string, nth = 0) =>
  photo.steps.filter((step) => step.toolId === toolId)[nth].id;

const boxOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  const found = step ? placedBox(step) : null;
  if (!found) throw new Error('no box');
  return found.box;
};

describe('flipSteps', () => {
  it('mirrors one item in place, and twice is as it was', () => {
    const photo = placed(EMPTY, 'layer:shape', { ...box(0.1), rotation: 20 });
    const id = idOf(photo, 'layer:shape');
    const once = after(photo, flipSteps(photo, [id], 'horizontal', FRAME));
    expect(boxOf(once, id)).toMatchObject({
      x: 0.1,
      rotation: -20,
      flipX: true,
    });
    const twice = after(once, flipSteps(once, [id], 'horizontal', FRAME));
    expect(boxOf(twice, id)).toEqual({ ...box(0.1), rotation: 20 });
    expect(flipSteps(photo, ['nothing'], 'vertical')).toBeNull();
  });

  it('mirrors several about the box around them all, in one edit', () => {
    let photo = placed(EMPTY, 'layer:shape', box(0.1));
    photo = placed(photo, 'layer:shape', box(0.6));
    const ids = photo.steps
      .filter((step) => placedBox(step))
      .map((step) => step.id);
    const edit = flipSteps(photo, ids, 'horizontal', FRAME);
    expect(edit?.label).toBe('Flip horizontal');
    const flipped = after(photo, edit);
    // Box around them is 0.1–0.8: the left one lands at the right.
    expect(boxOf(flipped, ids[0]).x).toBeCloseTo(0.6);
    expect(boxOf(flipped, ids[0]).flipX).toBe(true);
    const down = after(photo, flipSteps(photo, ids, 'vertical', FRAME));
    expect(boxOf(down, ids[0]).y).toBeCloseTo(0.2);
    expect(boxOf(down, ids[0]).flipY).toBe(true);
  });
});

describe('skewSteps', () => {
  it('slants each item, and taking it off leaves the box plain', () => {
    const photo = placed(EMPTY, 'layer:path', box(0.3));
    const id = idOf(photo, 'layer:path');
    const slanted = after(photo, skewSteps(photo, [id], { x: 20 }));
    expect(boxOf(slanted, id)).toEqual({ ...box(0.3), skewX: 20 });
    const both = after(slanted, skewSteps(slanted, [id], { y: -100 }));
    expect(boxOf(both, id)).toMatchObject({ skewX: 20, skewY: -80 });
    const plain = after(both, skewSteps(both, [id], { x: 0, y: 0 }));
    expect(boxOf(plain, id)).toEqual(box(0.3));
    expect(skewSteps(plain, [id], { x: 0 })).toBeNull();
  });

  it('keeps the slant and mirror when the items move or turn together', () => {
    const photo = placed(EMPTY, 'layer:shape', box(0.3));
    const id = idOf(photo, 'layer:shape');
    const bent = after(
      photo,
      flipSteps(
        after(photo, skewSteps(photo, [id], { x: 15 })),
        [id],
        'vertical',
      ),
    );
    const moved = after(
      bent,
      transformSteps(bent, [id], {
        from: { x: 0.3, y: 0.2, width: 0.2, height: 0.2 },
        to: { x: 0.4, y: 0.2, width: 0.2, height: 0.2 },
        rotation: 30,
      }),
    );
    expect(boxOf(moved, id)).toMatchObject({ skewX: -15, flipY: true });
  });
});

describe('distortStep and warpStep', () => {
  it('bend pictures only', () => {
    let photo = placed(EMPTY, 'layer:shape', box(0.1));
    photo = placed(photo, 'layer:image', box(0.5));
    const shape = idOf(photo, 'layer:shape');
    const image = idOf(photo, 'layer:image');
    expect(isBendable(photo, shape)).toBe(false);
    expect(isBendable(photo, image)).toBe(true);
    expect(
      distortStep(photo, shape, [0, 0, 1, 0, 1, 1, 0, 1], FRAME),
    ).toBeNull();
    expect(warpStep(photo, shape, warpStyle('arc', 50), FRAME)).toBeNull();
  });

  it('puts the corners where asked, and takes them off again', () => {
    const photo = placed(EMPTY, 'layer:bitmap', box(0.2, 0.2, 0.4));
    const id = idOf(photo, 'layer:bitmap');
    const points = [0.25, 0.2, 0.55, 0.25, 0.6, 0.6, 0.2, 0.55];
    const edit = distortStep(photo, id, points, FRAME);
    expect(edit).toMatchObject({ label: 'Distort', live: true });
    const bent = after(photo, edit);
    const corners = cornersOnImage(boxOf(bent, id), FRAME);
    corners.forEach((n, i) => {
      expect(n).toBeCloseTo(points[i], 4);
    });
    // A bow tie is refused.
    expect(
      distortStep(bent, id, [0.2, 0.2, 0.6, 0.2, 0.2, 0.6, 0.6, 0.6], FRAME),
    ).toBeNull();
    const plain = after(bent, distortStep(bent, id, null, FRAME));
    expect(boxOf(plain, id).corners).toBeUndefined();
  });

  it('starts an image kept whole from the box of what shows', () => {
    const photo = placed(EMPTY, 'layer:image', box(0.2, 0.2, 0.4));
    const id = idOf(photo, 'layer:image');
    // A picture as wide as its box (400 × 200 px) changes nothing flat.
    expect(warpStep(photo, id, warpStyle('flag', 0), FRAME, 2)).toBeNull();
    const arched = after(
      photo,
      warpStep(photo, id, warpStyle('arc', 100), FRAME, 4),
    );
    const bent = boxOf(arched, id);
    expect(bent.warp?.columns).toBe(5);
    // Fitted to a 4:1 picture first (height 0.2 of the frame), then grown
    // up to hold the arc.
    expect(bent.x).toBeCloseTo(0.2);
    expect(bent.y).toBeLessThan(0.3);
    const flat = after(arched, warpStep(arched, id, null, FRAME));
    expect(boxOf(flat, id).warp).toBeUndefined();
  });
});

describe('addLiquifyStrokes', () => {
  it('adds strokes to a liquify layer, after the ones it has', () => {
    const photo = after(
      EMPTY,
      addLayer(EMPTY, { toolId: 'layer:liquify', name: 'Liquify' }, []),
    );
    const id = idOf(photo, 'layer:liquify');
    const stroke = {
      erase: false,
      mode: 'bloat' as const,
      size: 20,
      strength: 60,
      points: [0.5, 0.5],
    };
    const once = after(photo, addLiquifyStrokes(photo, id, [stroke]));
    const twice = after(
      once,
      addLiquifyStrokes(once, id, [{ ...stroke, mode: 'push' }]),
    );
    const strokes = twice.steps.find((step) => step.id === id)?.values
      .strokes as { mode: string }[];
    expect(strokes.map((each) => each.mode)).toEqual(['bloat', 'push']);
    expect(addLiquifyStrokes(twice, id, [])).toBeNull();
    const other = placed(EMPTY, 'layer:shape', box(0.1));
    expect(
      addLiquifyStrokes(other, idOf(other, 'layer:shape'), [stroke]),
    ).toBeNull();
  });
});
