import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  insertStep,
  PERSPECTIVE_CROP_TOOL,
  type PhotoDocument,
  settleOn,
  TURN_TOOL,
  wholeOf,
} from '../../src';

const SIZE = { width: 1200, height: 800 };
const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const HALF = { x: 0.5, y: 0, width: 0.5, height: 0.5 };

function make(...edits: ((photo: PhotoDocument) => unknown)[]): PhotoDocument {
  let photo = EMPTY;
  for (const edit of edits) {
    const made = edit(photo) as ReturnType<typeof insertStep>;
    if (!made) throw new Error('no edit');
    photo = settleOn(photo, made, SIZE);
  }
  return photo;
}

const add =
  (toolId: string, values: Record<string, unknown> = {}) =>
  (photo: PhotoDocument) =>
    insertStep(
      { ...photo, selection: { kind: 'output' } },
      {
        toolId,
        index: photo.steps.length,
        values: values as never,
        others: [],
      },
    );

const onOf = (photo: Pick<PhotoDocument, 'steps'>) =>
  photo.steps.filter((step) => step.enabled).map(({ toolId }) => toolId);

describe('the whole photo a frame is put on', () => {
  it('is the photo as it is while nothing is cut off', () => {
    const photo = make(
      add('layer:adjust', { exposure: 1 }),
      add('layer:shape'),
    );
    expect(wholeOf(photo, CROP_TOOL, SIZE)).toBeNull();
    expect(wholeOf(photo, PERSPECTIVE_CROP_TOOL, SIZE)).toBeNull();
    // Turned by quarters, it is seen as it is.
    const turned = make(add(TURN_TOOL, { rotate: 90 }));
    expect(wholeOf(turned, PERSPECTIVE_CROP_TOOL, SIZE)).toBeNull();
  });

  it('puts what is cropped back, and says where the photo is on it', () => {
    const photo = make(
      add('layer:adjust', { exposure: 1 }),
      add(CROP_TOOL, { area: HALF }),
    );
    for (const under of [CROP_TOOL, PERSPECTIVE_CROP_TOOL] as const) {
      const whole = wholeOf(photo, under, SIZE);
      expect(whole?.size).toEqual(SIZE);
      expect(whole && onOf(whole.photo)).toEqual(['layer:adjust']);
      // The crop's frame is on its ground (`cropGround`).
      expect(whole?.now).toEqual(
        under === CROP_TOOL ? null : { box: HALF, turn: 0 },
      );
    }
  });

  it('keeps what is on the photo where it is on it', () => {
    const at = { x: 0.6, y: 0.1, width: 0.2, height: 0.2, rotation: 0 };
    const photo = make(add('layer:shape', { placement: at }), (now) =>
      add(CROP_TOOL, { area: HALF })(now),
    );
    const whole = wholeOf(photo, CROP_TOOL, SIZE);
    const shape = whole?.photo.steps.find(
      ({ toolId }) => toolId === 'layer:shape',
    );
    const placed = shape?.values.placement as typeof at;
    expect(placed.x).toBeCloseTo(at.x);
    expect(placed.width).toBeCloseTo(at.width);
  });

  it('undoes the straightening: level, all of the photo is there', () => {
    const photo = make(
      add(TURN_TOOL, { angle: 10 }),
      add(CROP_TOOL, { area: { x: 0.5, y: 0.5, width: 0.5, height: 0.5 } }),
    );
    const crop = wholeOf(photo, CROP_TOOL, SIZE);
    expect(crop && onOf(crop.photo)).toEqual([TURN_TOOL]);
    expect(crop?.photo.steps[0].values.angle).toBe(0);
    expect(crop?.size).toEqual(SIZE);
    const whole = wholeOf(photo, PERSPECTIVE_CROP_TOOL, SIZE);
    expect(whole?.size).toEqual(SIZE);
    expect(whole?.photo.steps[0].values.angle).toBe(0);
    // Its middle is a quarter of the straightened picture off the middle,
    // and it leans back by what was straightened.
    const { box, turn } = whole?.now ?? { box: HALF, turn: 0 };
    expect(turn).toBe(-10);
    const [dx, dy] = [
      (box.x + box.width / 2 - 0.5) * SIZE.width,
      (box.y + box.height / 2 - 0.5) * SIZE.height,
    ];
    expect(Math.hypot(dx, dy)).toBeCloseTo(
      Math.hypot(box.width * SIZE.width, box.height * SIZE.height) / 2,
      0,
    );
    const lean = (10 * Math.PI) / 180;
    expect(dx * Math.cos(lean) - dy * Math.sin(lean)).toBeCloseTo(
      (box.width * SIZE.width) / 2,
      0,
    );
  });

  it('has no place for the photo once its corners straightened it', () => {
    const photo = make(
      add(PERSPECTIVE_CROP_TOOL, {
        top: { x1: 0.1, y1: 0.1, x2: 0.9, y2: 0.2 },
      }),
      add('layer:shape'),
    );
    const whole = wholeOf(photo, PERSPECTIVE_CROP_TOOL, SIZE);
    expect(whole?.now).toBeNull();
    expect(whole?.size).toEqual(SIZE);
    // What was on the straightened picture has no place on this one.
    expect(whole && onOf(whole.photo)).toEqual([]);
    // For the crop, it is the picture the crop is on.
    expect(wholeOf(photo, CROP_TOOL, SIZE)).toBeNull();
  });

  it('runs no model, and has no text held at a side of what was cropped', () => {
    const photo = make(
      add('layer:cutout'),
      add('layer:text', { position: 'bottom-right' }),
      add('layer:text', { position: 'free' }),
      add(CROP_TOOL, { area: HALF }),
    );
    const whole = wholeOf(photo, CROP_TOOL, SIZE);
    const on = whole?.photo.steps.filter((step) => step.enabled) ?? [];
    expect(
      on.map(({ toolId, values }) => [toolId, values.position]),
    ).toContainEqual(['layer:text', 'free']);
    expect(on.some(({ toolId }) => toolId === 'layer:cutout')).toBe(false);
    expect(on.filter(({ toolId }) => toolId === 'layer:text')).toHaveLength(1);
  });

  it('is laid out without the size the photo is given last', () => {
    const photo = make(
      add(CROP_TOOL, { area: HALF }),
      add('layer:upscale', { factor: 2 }),
    );
    const under = PERSPECTIVE_CROP_TOOL;
    expect(wholeOf(photo, CROP_TOOL, SIZE)?.size).toEqual(SIZE);
    const whole = wholeOf(photo, under, SIZE);
    expect(whole?.size).toEqual(SIZE);
    expect(whole?.now).toEqual({ box: HALF, turn: 0 });
    // Framed after the crop, the photo is no part of it.
    const framed = make(add(CROP_TOOL, { area: HALF }), add('layer:framing'));
    expect(wholeOf(framed, under, SIZE)?.now).toBeNull();
  });
});
