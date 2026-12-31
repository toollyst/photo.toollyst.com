import {
  type Placement,
  pictureMap,
  type Rect,
  type Stroke,
  warpStyle,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addBoard,
  addLayer,
  aloneJobs,
  BITMAP_TOOL,
  bakeLayers,
  bakePlan,
  distortStep,
  type PhotoDocument,
  paintRetouch,
  resetTransform,
  retouchOn,
  settle,
  transformSteps,
  updateStepValues,
  warpStep,
} from '../../src';
import { bentMove } from '../../src/mask/linked-mask';
import { after, EMPTY } from '../fixtures';

/* Strokes on a picture that is bent, and on one its layer moves: where they are kept, and how they go with it (docs/build/items/S-96.md). */

const FRAME = { width: 1200, height: 800 };
const BOX: Placement = { x: 0.2, y: 0.2, width: 0.5, height: 0.5, rotation: 0 };
const QUAD = [0.2, 0.25, 0.7, 0.2, 0.75, 0.8, 0.25, 0.7];

const spot = ([x, y]: readonly [number, number]): Stroke => ({
  erase: false,
  size: 4,
  points: [x, y],
  from: { x: 0.3, y: 0.3 },
});

const withPicture = (): PhotoDocument =>
  after(
    EMPTY,
    addBoard(EMPTY, {
      name: 'Poster',
      contents: [
        { toolId: BITMAP_TOOL, values: { asset: 'a', placement: BOX } },
      ],
      others: [],
    }),
  );

function paint(photo: PhotoDocument, stroke: Stroke): PhotoDocument {
  const edit = paintRetouch(
    photo,
    { kind: 'heal', stroke, on: retouchOn(photo) },
    { frame: FRAME },
    [],
  );
  if (!edit) throw new Error('nothing painted');
  return settle(photo, edit);
}

const pictureOf = (photo: PhotoDocument) =>
  photo.steps.find(({ toolId }) => toolId === BITMAP_TOOL);
const boardOf = (photo: PhotoDocument) =>
  photo.steps.find(({ toolId }) => toolId === 'layer:board');
const healOf = (photo: PhotoDocument) =>
  photo.steps.find(({ toolId }) => toolId === 'layer:heal');
const strokesOf = (photo: PhotoDocument) =>
  (healOf(photo)?.values.strokes ?? []) as Stroke[];
const strokeOf = (photo: PhotoDocument) => strokesOf(photo)[0];
const FULL: Placement = { x: 0, y: 0, width: 1, height: 1, rotation: 0 };

/** Where the picture's own point (s, t) shows, in 0–1 of the photo. */
function shows(photo: PhotoDocument, s: number, t: number): [number, number] {
  const share = ([x, y]: [number, number]): [number, number] => [
    x / FRAME.width,
    y / FRAME.height,
  ];
  const own = share(
    pictureMap(pictureOf(photo)?.values.placement as Placement, FRAME)(s, t),
  );
  const { placement = FULL, source = FULL } = (boardOf(photo)?.values ??
    {}) as { placement?: Placement; source?: Rect };
  return share(
    pictureMap(placement, FRAME)(
      (own[0] - source.x) / source.width,
      (own[1] - source.y) / source.height,
    ),
  );
}

const SPOT = [0.3, 0.6] as const;

/** The stroke is still on the spot of the picture it was painted on. */
function onTheSpot(photo: PhotoDocument) {
  const [x, y] = strokeOf(photo).points;
  const [wx, wy] = shows(photo, ...SPOT);
  expect(Math.abs(x - wx) * FRAME.width).toBeLessThan(0.05);
  expect(Math.abs(y - wy) * FRAME.height).toBeLessThan(0.05);
}

const picked = (photo: PhotoDocument, stepId?: string): PhotoDocument => ({
  ...photo,
  selection: { kind: 'step', stepId: stepId ?? '' },
});

function bend(photo: PhotoDocument, id: string, how: 'corners' | 'warp') {
  const edit =
    how === 'corners'
      ? distortStep(photo, id, QUAD, FRAME)
      : warpStep(photo, id, warpStyle('arc', 40), FRAME);
  if (!edit) throw new Error('not bent');
  return settle(photo, edit);
}

const change = (
  photo: PhotoDocument,
  edit: Parameters<typeof settle>[1] | null,
) => {
  if (!edit) throw new Error('nothing changed');
  return settle(photo, edit);
};
const TURN = {
  from: { x: 0.2, y: 0.2, width: 0.5, height: 0.5 },
  to: { x: 0.1, y: 0.3, width: 0.6, height: 0.6 },
  rotation: 25,
  size: FRAME,
};

describe('a stroke on a bent picture', () => {
  for (const how of ['corners', 'warp'] as const) {
    it(`goes with it moved, turned and bent again: ${how}`, () => {
      const flat = withPicture();
      const id = pictureOf(flat)?.id as string;
      let photo = bend(flat, id, how);
      expect(retouchOn(photo)).toMatchObject({ on: 'layer', name: 'Poster' });
      photo = paint(photo, spot(shows(photo, ...SPOT)));
      expect(healOf(photo)?.groupId).toBe(pictureOf(photo)?.groupId);
      expect(healOf(photo)?.onShown).toBeUndefined();
      onTheSpot(photo);
      photo = change(photo, transformSteps(photo, [id], TURN));
      onTheSpot(photo);
      const again = QUAD.map((n, i) => n + (i % 3) * 0.03);
      photo = change(photo, distortStep(photo, id, again, FRAME));
      onTheSpot(photo);
      photo = change(photo, warpStep(photo, id, warpStyle('flag', -30), FRAME));
      onTheSpot(photo);
      photo = change(photo, resetTransform(photo, [id], FRAME));
      onTheSpot(photo);
    });
  }

  it('is as large as the picture there became', () => {
    const flat = paint(withPicture(), spot(shows(withPicture(), ...SPOT)));
    const id = pictureOf(flat)?.id as string;
    const twice = change(
      flat,
      distortStep(flat, id, [0, 0, 1, 0, 1, 1, 0, 1], FRAME),
    );
    expect(strokeOf(twice).size).toBeCloseTo(8, 2);
  });
});

describe('a stroke on a picture its layer moves', () => {
  const moved = (values: Record<string, unknown>) => {
    const flat = withPicture();
    const own = boardOf(flat);
    if (!own) throw new Error('no layer');
    return picked(
      {
        ...flat,
        steps: flat.steps.map((step) =>
          step === own
            ? { ...step, values: { ...step.values, ...values } }
            : step,
        ),
      },
      pictureOf(flat)?.id,
    );
  };
  const placement = {
    x: 0.1,
    y: 0.1,
    width: 0.8,
    height: 0.6,
    rotation: 15,
    corners: [0, 0.1, 0.9, 0, 1, 1, 0.1, 0.8],
  };

  it('is laid on the layer as it shows, and goes with it', () => {
    let photo = moved({ placement, source: BOX });
    photo = paint(photo, spot(shows(photo, ...SPOT)));
    const heal = healOf(photo);
    expect(heal?.onShown).toBe(true);
    expect(heal?.values.sample).toBe('layer');
    expect(photo.steps.at(-1)).toBe(heal);
    // The next one goes on the same.
    const two = paint(photo, spot(shows(photo, 0.7, 0.3)));
    expect(strokesOf(two)).toHaveLength(2);
    onTheSpot(photo);
    const own = boardOf(photo)?.id as string;
    photo = change(photo, transformSteps(photo, [own], TURN));
    onTheSpot(photo);
    photo = change(photo, warpStep(photo, own, warpStyle('arc', 30), FRAME));
    onTheSpot(photo);
    photo = change(
      photo,
      updateStepValues(
        photo,
        own,
        { ...boardOf(photo)?.values, source: { ...BOX, x: 0.25, width: 0.4 } },
        FRAME,
      ),
    );
    onTheSpot(photo);
    photo = change(photo, resetTransform(photo, [own], FRAME));
    onTheSpot(photo);
  });

  it('stays over what is put on the layer after it', () => {
    let photo = moved({ placement });
    photo = paint(photo, spot([0.4, 0.4]));
    photo = after(
      photo,
      addLayer(photo, { toolId: 'layer:text', name: 'Title' }, []),
    );
    const group = pictureOf(photo)?.groupId;
    const steps = photo.steps.map((step) =>
      step.toolId === 'layer:text' ? { ...step, groupId: group } : step,
    );
    const together = settle(photo, {
      steps,
      selection: photo.selection,
    });
    expect(together.steps.at(-1)?.toolId).toBe('layer:heal');
  });

  it('is drawn alone, and made pixels, where it shows', () => {
    const photo = paint(moved({ placement }), spot([0.4, 0.4]));
    const id = pictureOf(photo)?.groupId as string;
    const jobs = aloneJobs(photo, id, { unmixed: true });
    expect(jobs[0].layers[0].props.placement).toMatchObject(placement);
    expect(jobs.at(-1)?.onShown).toBe(true);
    const bake = { kind: 'rasterize', id } as const;
    const plan = bakePlan(photo, bake);
    if (!plan) throw new Error('no plan');
    const made = bakeLayers(photo, bake, {
      assetId: 'b',
      placement: BOX,
      plan,
    });
    const own = made?.steps.find(({ toolId }) => toolId === 'layer:board');
    expect(own?.values.placement).toBeUndefined();
    expect(made?.steps.some((step) => step.onShown)).toBe(false);
  });
});

describe('the way a bend takes a point', () => {
  it('goes on past the picture’s edge as it was going there', () => {
    const to = { ...BOX, corners: [0, 0, 1, 0.1, 1, 0.9, 0, 1] };
    const move = bentMove(BOX, to, FRAME);
    if (!move) throw new Error('flat');
    const [edge] = [move(0.7, 0.45)];
    const [out] = [move(0.71, 0.45)];
    const [far] = [move(0.72, 0.45)];
    expect(out[0]).toBeGreaterThan(edge[0]);
    expect(far[0] - out[0]).toBeCloseTo(out[0] - edge[0], 4);
  });
});
