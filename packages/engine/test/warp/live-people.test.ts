import { describe, expect, it } from 'vitest';

import {
  allShape,
  type BodyShape,
  bodyBendSteps,
  ownShape,
} from '../../src/layers/body/field';
import { faceBend } from '../../src/layers/face/field';
import { type FaceShape, PLAIN_FACE } from '../../src/layers/face/map';
import { finish } from '../../src/selection/edging/plane';
import { Apart } from '../../src/warp/apart';
import { type LiveBend, LiveWarp } from '../../src/warp/live';
import type { FieldOnBox } from '../../src/warp/on-box';
import { readSteps } from '../../src/warp/read';
import { bodyAt } from '../../testing/bodies';
import { FACE } from '../layers/face/drawn-face';

/*
 * A face or a body as a hand reshapes it, against the photo drawn so: once
 * the hand rests nothing may jump.
 */

const SIDE = 400;
const WHOLE = { left: 0, top: 0, right: SIDE, bottom: SIDE };

/** Someone (an oval and all under it) before soft bars, and how much of each pixel they are. */
const pixels = new Uint8ClampedArray(SIDE * SIDE * 4);
const mask = new Uint8Array(SIDE * SIDE);
for (let y = 0; y < SIDE; y++) {
  for (let x = 0; x < SIDE; x++) {
    const i = y * SIDE + x;
    const far = Math.hypot((x + 0.5 - 200) / 62, (y + 0.5 - 200) / 82);
    const head = Math.min(1, Math.max(0, (1 - far) * 30 + 0.5));
    const trunk = Math.min(
      1,
      Math.max(0, 80.5 - Math.abs(x + 0.5 - 200)),
      Math.max(0, y - 285),
    );
    const a = Math.max(head, trunk);
    const wall = 120 + 60 * Math.sin(y / 5 + x / 25);
    const skin = 200 + 20 * Math.sin(x / 6) * Math.cos(y / 7);
    for (let c = 0; c < 3; c++) {
      pixels[i * 4 + c] = wall * (1 - a) + (skin - c * 25) * a;
    }
    pixels[i * 4 + 3] = 255;
    mask[i] = Math.round(a * 255);
  }
}
const edge = { soft: 8, rim: 1 };
const apartNow = () => {
  const on = { pixels, mask, width: SIDE, height: SIDE, ...edge };
  const apart = finish(Apart.of(on));
  if (!apart) throw new Error('all one');
  return apart;
};

const liveOf = (alone: boolean) => {
  const live = new LiveWarp();
  const picture = {
    view: {
      width: SIDE,
      height: SIDE,
      left: 0,
      top: 0,
      scaleX: 1,
      scaleY: 1,
    },
    size: { width: SIDE, height: SIDE },
    base: pixels,
    under: null,
  };
  if (alone) {
    const apart = apartNow();
    const plate = apart.plate();
    live.setPicture({
      ...picture,
      base: finish(apart.alone(WHOLE)),
      under: plate.pixels,
      ask: plate.ask,
    });
  } else live.setPicture(picture);
  return live;
};

/** What of the photo is drawn over by it, and with what. */
function shown(live: LiveWarp, bend: LiveBend, moving = false) {
  const box = live.bend(bend, { moving, all: false });
  const made = box && live.pixels(box, 1);
  const out = pixels.slice();
  if (!made) return out;
  for (let y = 0; y < made.height; y++) {
    const from = made.data.subarray(
      y * made.width * 4,
      (y + 1) * made.width * 4,
    );
    out.set(from, ((made.box.top + y) * SIDE + made.box.left) * 4);
  }
  return out;
}

/** The photo drawn so. */
function drawn(
  data: Uint8ClampedArray,
  bend: FieldOnBox | null,
  alone: boolean,
) {
  if (!bend) return data;
  const { box, field } = bend;
  const wide = box.right - box.left;
  const high = box.bottom - box.top;
  const cut = (from: ArrayLike<number>, each: number) => {
    const out = new Uint8ClampedArray(wide * high * each);
    for (let y = 0; y < high; y++) {
      for (let k = 0; k < wide * each; k++) {
        out[y * wide * each + k] =
          from[((box.top + y) * SIDE + box.left) * each + k];
      }
    }
    return out;
  };
  const size = { width: wide, height: high };
  const all = { left: 0, top: 0, right: wide, bottom: high };
  const own = cut(data, 4);
  const apart = alone
    ? finish(Apart.of({ pixels: own, mask: cut(mask, 1), ...size, ...edge }))
    : null;
  const from = apart ? finish(apart.alone(all)) : own;
  const out = new Uint8ClampedArray(own.length);
  const part = { data: from, left: 0, top: 0, wide, high };
  finish(readSteps(part, field, size, all, out, { sharp: true }));
  if (apart) finish(apart.over(all, out));
  const whole = data.slice();
  for (let y = 0; y < high; y++) {
    whole.set(
      out.subarray(y * wide * 4, (y + 1) * wide * 4),
      ((box.top + y) * SIDE + box.left) * 4,
    );
  }
  return whole;
}

/** How far apart two pictures are, 0–255: in most of what was changed, and at the most. */
function apartBy(a: Uint8ClampedArray, b: Uint8ClampedArray) {
  const off: number[] = [];
  for (let i = 0; i < a.length; i += 4) {
    if (a[i] === pixels[i] && b[i] === pixels[i]) continue;
    off.push(Math.abs(a[i] - b[i]));
  }
  off.sort((x, y) => x - y);
  return { most: off[Math.floor(off.length * 0.99)] ?? 0, count: off.length };
}

const face = (shape: Partial<FaceShape>): LiveBend => ({
  kind: 'face',
  points: FACE,
  shape: { ...PLAIN_FACE, ...shape },
});
const SLIM = { width: -50, jawline: -40, eyeSize: 40, smile: 40 };

describe('a face as a hand reshapes it', () => {
  it('is the photo drawn so, once the hand rests', () => {
    for (const alone of [false, true]) {
      const live = liveOf(alone);
      shown(live, face({}));
      shown(live, face({ width: -20 }), true);
      const now = shown(live, face(SLIM));
      const shape = { ...PLAIN_FACE, ...SLIM };
      const { most, count } = apartBy(
        now,
        drawn(pixels, faceBend(FACE, shape, SIDE, SIDE), alone),
      );
      expect(count).toBeGreaterThan(5000);
      expect(most).toBeLessThanOrEqual(3);
    }
  });

  it('gives back all it moved when it is put back', () => {
    const live = liveOf(false);
    shown(live, face({}));
    const box = live.bend(face({ head: -80 }), { moving: true, all: false });
    const back = live.bend(face({}), { moving: true, all: false });
    expect(back).toEqual(box);
    const { most } = apartBy(shown(live, face({})), pixels);
    expect(most).toBe(0);
  });

  it('has nothing to show where nothing was set', () => {
    const live = liveOf(false);
    expect(live.bend(face({}), { moving: false, all: true })).toBeNull();
  });
});

describe('a body as a hand reshapes it', () => {
  it('is the photo drawn so, longer legs stretching what is behind too', () => {
    const points = bodyAt(0.5, 0.25, 0.7);
    const NONE = {
      shoulders: 0,
      arms: 0,
      waist: 0,
      hips: 0,
      thighs: 0,
      legs: 0,
    };
    for (const set of [
      { waist: -60, hips: -40 },
      { waist: -60, legs: 60 },
      { legs: 60 },
    ]) {
      const shape: BodyShape = { ...NONE, ...set };
      for (const alone of [false, true]) {
        const live = liveOf(alone);
        const now = shown(live, { kind: 'body', points, shape });
        const bendOf = (by: BodyShape) =>
          finish(bodyBendSteps(points, by, SIDE, SIDE));
        const then = alone
          ? drawn(
              drawn(pixels, bendOf(ownShape(shape)), true),
              bendOf(allShape(shape)),
              false,
            )
          : drawn(pixels, bendOf(shape), false);
        const { most, count } = apartBy(now, then);
        expect(count).toBeGreaterThan(500);
        // Two at once are read twice when they are drawn, once as they move.
        expect(most).toBeLessThanOrEqual(shape.legs && alone ? 14 : 3);
      }
    }
  });
});
