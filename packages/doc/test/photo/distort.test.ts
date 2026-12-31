import { cornersOnImage, type Placement, warpStyle } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  addLiquifyStrokes,
  distortStep,
  flipSteps,
  isBendable,
  type PhotoDocument,
  placedBox,
  type Step,
  skewSteps,
  transformSteps,
  updateStepValues,
  warpStep,
} from '../../src';
import { after, EMPTY } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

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
    expect(boxOf(both, id)).toMatchObject({ skewX: 20, skewY: -89.99 });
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

  it('bend a whole layer as a smart object, named by its id', () => {
    const photo = placed(EMPTY, 'layer:shape', box(0.1));
    const layer = photo.steps.find((step) => step.toolId === 'layer:shape')
      ?.groupId as string;
    const board = idOf(photo, 'layer:board');
    expect(isBendable(photo, layer)).toBe(true);
    const points = [0.1, 0, 0.8, 0.1, 1, 1, -0.2, 0.9];
    const placementOf = (document: PhotoDocument) =>
      document.steps.find((step) => step.id === board)?.values
        .placement as Placement;
    const bent = after(photo, distortStep(photo, layer, points, FRAME));
    cornersOnImage(placementOf(bent), FRAME).forEach((n, i) => {
      expect(n).toBeCloseTo(points[i], 4);
    });
    const waved = after(
      photo,
      warpStep(photo, board, warpStyle('wave', 40), FRAME),
    );
    expect(placementOf(waved).warp).toBeTruthy();
  });

  it('starts an image kept whole from the box of what shows', () => {
    const photo = placed(EMPTY, 'layer:image', box(0.2, 0.2, 0.4));
    const id = idOf(photo, 'layer:image');
    // A picture as wide as its box (400 × 200 px) changes nothing flat.
    expect(warpStep(photo, id, warpStyle('flag', 0), FRAME, 2)).toBeNull();
    const arched = after(
      photo,
      warpStep(photo, id, warpStyle('arch', 100), FRAME, 4),
    );
    const bent = boxOf(arched, id);
    expect(bent.warp?.columns).toBe(5);
    // Fitted to a 4:1 picture first (height 0.2 of the frame), then grown
    // up to hold the arch.
    expect(bent.x).toBeCloseTo(0.2);
    expect(bent.y).toBeLessThan(0.3);
    const flat = after(arched, warpStep(arched, id, null, FRAME));
    expect(boxOf(flat, id).warp).toBeUndefined();
  });

  it('takes a warp off back to the box, and puts another on in its place', () => {
    const near = (a: Placement, b: Placement) => {
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(a[key]).toBeCloseTo(b[key], 4);
      }
    };
    const photo = placed(EMPTY, 'layer:bitmap', box(0.2, 0.2, 0.4));
    const id = idOf(photo, 'layer:bitmap');
    const warp = (document: PhotoDocument, bend: number | null) =>
      after(
        document,
        warpStep(
          document,
          id,
          bend === null ? null : warpStyle('arc', bend),
          FRAME,
        ),
      );
    const twice = warp(warp(photo, -9), -14);
    near(boxOf(twice, id), boxOf(warp(photo, -14), id));
    near(boxOf(warp(twice, null), id), box(0.2, 0.2, 0.4));
  });

  it('bends a layer drawn on the whole canvas round its art', () => {
    const photo = placed(EMPTY, 'layer:shape', box(0.1));
    const board = idOf(photo, 'layer:board');
    const valuesOf = (document: PhotoDocument) =>
      document.steps.find((step) => step.id === board)?.values ?? {};
    const warp = (document: PhotoDocument, bend: number | null) =>
      after(
        document,
        warpStep(
          document,
          board,
          bend === null ? null : warpStyle('arc', bend),
          FRAME,
        ),
      );
    const once = warp(photo, -9);
    const art = valuesOf(once).source as Placement;
    // The shape's box (100 × 100 px at 100, 100), not the canvas.
    expect(art.x).toBeCloseTo(0.1, 2);
    expect(art.width).toBeCloseTo(0.2, 2);
    const bent = valuesOf(once).placement as Placement;
    // Grown a little round the art, not round the canvas (−0.07, 1.14).
    expect(bent.x).toBeGreaterThan(0.05);
    expect(bent.width).toBeLessThan(0.3);
    // Again, and off: back to the box round the art.
    const off = valuesOf(warp(warp(once, -14), null)).placement as Placement;
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(off[key]).toBeCloseTo(art[key], 4);
    }
  });
});

describe('another picture in a bent box (RT-28)', () => {
  it('comes in without the perspective, the box back from before the warp', () => {
    const photo = placed(EMPTY, 'layer:image', box(0.2, 0.2, 0.4));
    const id = idOf(photo, 'layer:image');
    const step = (document: PhotoDocument) =>
      document.steps.find((each) => each.id === id) as Step;
    const swap = (document: PhotoDocument) =>
      after(
        document,
        updateStepValues(
          document,
          id,
          { ...step(document).values, photos: ['another'] },
          FRAME,
        ),
      );
    const warped = after(
      photo,
      warpStep(photo, id, warpStyle('arc', 60), FRAME),
    );
    expect(boxOf(warped, id).warp).toBeDefined();
    const unwarped = boxOf(swap(warped), id);
    expect(unwarped.warp).toBeUndefined();
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      expect(unwarped[key]).toBeCloseTo(box(0.2, 0.2, 0.4)[key], 4);
    }
    const distorted = after(
      photo,
      distortStep(
        photo,
        id,
        [0.25, 0.2, 0.55, 0.25, 0.6, 0.6, 0.2, 0.55],
        FRAME,
      ),
    );
    expect(boxOf(swap(distorted), id).corners).toBeUndefined();
    // The same picture, its other values changed: the bend stays.
    const same = after(
      warped,
      updateStepValues(
        warped,
        id,
        { ...step(warped).values, fit: 'cover' },
        FRAME,
      ),
    );
    expect(boxOf(same, id).warp).toBeDefined();
  });
});

describe('a box set anew through updateStepValues (RT-49)', () => {
  const step = (document: PhotoDocument, id: string) =>
    document.steps.find((each) => each.id === id) as Step;
  const set = (document: PhotoDocument, id: string, values: object) =>
    after(
      document,
      updateStepValues(
        document,
        id,
        { ...step(document, id).values, ...values },
        FRAME,
      ),
    );

  it('keeps its mirror, slant and bend, as a person’s and an agent’s edits do', () => {
    const photo = placed(EMPTY, 'layer:shape', {
      ...box(0.1),
      flipX: true,
      skewX: 20,
    });
    const id = idOf(photo, 'layer:shape');
    // The box as an agent gives it: x, y, size and turn alone.
    const moved = boxOf(set(photo, id, { placement: box(0.4) }), id);
    expect(moved).toMatchObject({ x: 0.4, flipX: true, skewX: 20 });
    // Said again, the mirror and slant go.
    const plain = boxOf(
      set(photo, id, { placement: { ...box(0.4), flipX: false, skewX: 0 } }),
      id,
    );
    expect(plain.flipX).toBeFalsy();
    expect(plain.skewX ?? 0).toBe(0);
  });

  it('keeps a bend with the same picture, drops it with another', () => {
    const photo = placed(EMPTY, 'layer:image', box(0.2, 0.2, 0.4));
    const id = idOf(photo, 'layer:image');
    const warped = after(
      photo,
      warpStep(photo, id, warpStyle('arc', 60), FRAME),
    );
    const moved = boxOf(set(warped, id, { placement: box(0.3) }), id);
    expect(moved.warp).toBeDefined();
    expect(moved.x).toBe(0.3);
    const swapped = boxOf(
      set(warped, id, { placement: box(0.3), photos: ['another'] }),
      id,
    );
    expect(swapped.warp).toBeUndefined();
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
