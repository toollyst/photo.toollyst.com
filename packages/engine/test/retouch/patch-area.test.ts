import { describe, expect, it } from 'vitest';
import {
  alongPlane,
  aroundHole,
  holeOf,
  landedHole,
  movedArea,
  PATCHED,
  type PatchSettings,
  patchOffset,
} from '../../src/retouch/patch-area';
import {
  type BoxValues,
  boundsOf,
  type PixelBox,
  valuesIn,
} from '../../src/retouch/pixels';
import { FLAT_PLANE, type PlaneEdges } from '../../src/retouch/plane';
import * as before from './patch-area-oracle';

/*
 * The Patch layer's area (`retouch/patch-area.ts`): where it is patched,
 * and the boxes each part of it is worked out in.
 */

describe('where an area is patched', () => {
  const above = (alpha: Uint8Array | Float32Array) =>
    Uint8Array.from(alpha, (a) => (a > PATCHED ? 1 : 0));

  it('is where its alpha is above the faintest, floats past 0–255 too', () => {
    const next = Math.fround(4.0000005);
    expect(next).toBeGreaterThan(4);
    const floats = Float32Array.of(
      ...[0, -0, 3.9999998, 4, next, 4.5, 255, 300, -1, 1e-30],
      ...[Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    );
    expect(holeOf(floats)).toEqual(above(floats));
    expect([...holeOf(floats)]).toEqual([
      0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 0,
    ]);
    const bytes = Uint8Array.from({ length: 256 }, (_, i) => i);
    expect(holeOf(bytes)).toEqual(above(bytes));
    expect(holeOf(new Uint8Array(0))).toHaveLength(0);
  });
});

const W = 121;
const H = 83;
const WHOLE = { x: 0, y: 0, width: W, height: H };

/** A floor seen from above it, its horizon at the picture's top fifth. */
const FLOOR: PlaneEdges = {
  top: { x1: 0.3, y1: 0.35, x2: 0.7, y2: 0.35 },
  bottom: { x1: 0, y1: 0.95, x2: 1, y2: 0.95 },
};
/** A wall going far away to the right, and one whose horizon is in the picture's middle. */
const WALL: PlaneEdges = {
  top: { x1: 0.05, y1: 0.05, x2: 0.9, y2: 0.4 },
  bottom: { x1: 0.05, y1: 0.95, x2: 0.9, y2: 0.6 },
};
const STEEP: PlaneEdges = {
  top: { x1: 0.4, y1: 0.55, x2: 0.6, y2: 0.55 },
  bottom: { x1: -0.6, y1: 1, x2: 1.6, y2: 1 },
};

/** The smallest part of an area where `inside` is. */
function partOf(
  area: Float32Array,
  inside: (alpha: number) => boolean,
): BoxValues<Float32Array> | null {
  const box = boundsOf(
    Uint8Array.from(area, (a) => (inside(a) ? 1 : 0)),
    W,
    H,
  );
  return box && { box, values: valuesIn({ box: WHOLE, values: area }, box) };
}

/** An ellipse of alpha 255 in `box` (it may pass the edge), its edge falling to nothing over `soft` pixels. */
function areaOf(box: PixelBox, soft: number, shape = 'ellipse') {
  const area = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = Math.abs(x + 0.5 - box.x - box.width / 2) / (box.width / 2);
      const dy = Math.abs(y + 0.5 - box.y - box.height / 2) / (box.height / 2);
      const past =
        (shape === 'rect' ? Math.max(dx, dy) : Math.hypot(dx, dy)) - 1;
      const depth = (past * Math.min(box.width, box.height)) / 2;
      const alpha = soft ? 0.5 - depth / soft : depth <= 0 ? 1 : 0;
      area[y * W + x] = 255 * Math.min(1, Math.max(0, alpha));
    }
  }
  return area;
}

/** What the layer works out in the area's own box (`layers/patch/gpu.ts`). */
function planned(area: Float32Array, settings: PatchSettings) {
  const drawn = partOf(area, (a) => a > 0);
  const lined = alongPlane(settings) && drawn;
  const along = lined ? movedArea(lined, W, H, settings) : null;
  const holed = partOf(area, (a) => a > PATCHED);
  const hole = holed && { box: holed.box, values: holeOf(holed.values) };
  const around =
    settings.mode === 'move' && hole ? aroundHole(hole, W, H) : null;
  const { moving, dx, dy } = patchOffset(settings, W, H);
  const landing = along
    ? { box: along.landing.box, values: holeOf(along.landing.values) }
    : hole && {
        ...hole,
        box: moving
          ? { ...hole.box, x: hole.box.x + dx, y: hole.box.y + dy }
          : hole.box,
      };
  const landed = landing && landedHole(landing, W, H);
  return { along, hole, around, landed };
}

/** How many values of two arrays differ in any bit. */
function apart<T extends Uint8Array | Float32Array>(one: T, other: T) {
  const bits = (a: T) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  const [a, b] = [bits(one), bits(other)];
  let count = Math.abs(a.length - b.length);
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) count++;
  return count;
}

/** Holds the plan in the area's box to the one over the whole picture. */
function hold(area: Float32Array, settings: PatchSettings) {
  const was = before.patchPlan(area, W, H, settings);
  const fill = settings.mode === 'move' ? before.filledBox(area, W, H) : null;
  const lands = before.landedBox(was.landing, W, H);
  const { along, hole, around, landed } = planned(area, settings);
  expect(patchOffset(settings, W, H).take).toEqual(was.take);
  expect(Boolean(along)).toBe(Boolean(was.mover));
  expect(around).toEqual(fill?.box ?? null);
  if (fill && hole) {
    expect(apart(valuesIn(hole, WHOLE), fill.hole)).toBe(0);
  }
  expect(landed?.box ?? null).toEqual(lands?.box ?? null);
  if (lands && landed) {
    const own = before.cropOf(lands.hole, W, lands.box);
    expect(apart(landed.values, own)).toBe(0);
  }
  if (along) {
    // The moved alpha, all over the picture: nothing lands past its box.
    expect(apart(valuesIn(along.landing, WHOLE), was.landing)).toBe(0);
  }
  return { along, landed, around };
}

const settingsOf = (
  mode: string,
  byX: number,
  byY: number,
  plane = FLAT_PLANE,
): PatchSettings => ({
  mode,
  byX,
  byY,
  planeTop: plane.top,
  planeBottom: plane.bottom,
});

const AREAS = {
  middle: { x: 40, y: 30, width: 30, height: 24 },
  'at an edge': { x: -6, y: 30, width: 30, height: 24 },
  'in a corner': { x: 100, y: 65, width: 30, height: 30 },
  tiny: { x: 60, y: 40, width: 2, height: 2 },
};

describe('a patch planned in its area’s own box', () => {
  it.each(Object.entries(AREAS))('is the whole picture’s: %s', (_, box) => {
    for (const mode of ['patch', 'move', 'extend']) {
      for (const soft of [0, 3, 14]) {
        for (const shape of ['ellipse', 'rect']) {
          const area = areaOf(box, soft, shape);
          for (const [x, y] of [
            [0, 0],
            [25, 0],
            [-31.4, 18.7],
            [60, 60],
            [90, -70],
          ]) {
            hold(area, settingsOf(mode, x, y));
          }
        }
      }
    }
  });

  it('is nothing when it lands off the picture, or partly on it', () => {
    const area = areaOf(AREAS.middle, 3);
    expect(hold(area, settingsOf('extend', 200, 0)).landed).toBeNull();
    const { landed } = hold(area, settingsOf('extend', 70, 40));
    expect(landed?.box.width).toBeLessThan(AREAS.middle.width);
  });

  it('is nothing for a clear mask, or one only faintly drawn', () => {
    expect(planned(new Float32Array(W * H), settingsOf('move', 20, 0))).toEqual(
      { along: null, hole: null, around: null, landed: null },
    );
    const faint = areaOf(AREAS.middle, 6).map((a) => (a * PATCHED) / 255);
    hold(faint, settingsOf('move', 20, 0));
    hold(faint, settingsOf('move', 20, 0, FLOOR));
    expect(planned(faint, settingsOf('move', 20, 0)).hole).toBeNull();
  });

  it.each([
    ['a floor', FLOOR],
    ['a wall', WALL],
    ['past the horizon', STEEP],
  ])('is the whole picture’s along %s', (name, plane) => {
    let landed = 0;
    let whole = 0;
    for (const box of Object.values(AREAS)) {
      for (const soft of [0, 3, 14]) {
        const area = areaOf(box, soft);
        for (const mode of ['patch', 'move', 'extend']) {
          for (const [x, y] of [
            [0, 0],
            [20, 0],
            [-30, 15],
            [10, -45],
            [60, 60],
          ]) {
            const plan = hold(area, settingsOf(mode, x, y, plane));
            if (plan.landed) landed++;
            const at = plan.along?.landing.box;
            if (at && at.width === W && at.height === H) whole++;
          }
        }
      }
    }
    expect(landed).toBeGreaterThan(60);
    // Only what the horizon runs through is worked out over all of it.
    if (name === 'past the horizon') expect(whole).toBeGreaterThan(5);
    else expect(whole).toBeLessThan(landed / 2);
  });

  it('refuses an area over half the picture, as before', () => {
    const rows = (count: number) => {
      const area = new Float32Array(W * H);
      return area.fill(255, 0, count);
    };
    const half = Math.floor((W * H) / 2);
    const move = settingsOf('move', 10, 0);
    hold(rows(half), move);
    for (const plane of [FLAT_PLANE, FLOOR]) {
      const settings = settingsOf('move', 10, 0, plane);
      expect(() => before.filledBox(rows(half + 1), W, H)).toThrow(/too large/);
      expect(() => planned(rows(half + 1), settings)).toThrow(/too large/);
      // Patching one is not refused.
      hold(rows(half + 1), { ...settings, mode: 'patch' });
    }
  });
});
