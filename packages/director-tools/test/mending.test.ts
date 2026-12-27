import type { PhotoDocument, Step } from '@photo/doc';
import { describe, expect, test } from 'vitest';

import {
  changedIn,
  closerAt,
  laidWhere,
  liftedOff,
  mendedOf,
  softFills,
  withLanded,
} from '../src/check/mending';
import type { Pixels } from '../src/check/pixels';
import { BLOCK, qualityOf } from '../src/check/quality';

/*
 * What was moved and what was filled, judged by what it is to be like
 * (S-47): pictures with a defect put in them, and the same without.
 */

const [W, H] = [512, 384];

const picture = (color: (x: number, y: number) => number[]): Pixels => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      data.set([...color(x, y), 255], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
};

/** The same number for the same pixel, 0–1. */
const chance = (x: number, y: number) => {
  let at = (x * 73856093) ^ (y * 19349663);
  at = Math.imul(at ^ (at >>> 13), 1274126177);
  return ((at ^ (at >>> 16)) >>> 0) / 2 ** 32;
};

/** Sky on the left, a meadow of blades and gaps on the right. */
const ground = (x: number, y: number) => {
  if (x < 240) return [150, 190, 235];
  const by = chance(x >> 1, y >> 2) * 90 - 45;
  return [70 + by, 120 + by, 40 + by / 2];
};

/** The thing, with a dark rim of its own: how far (x, y) is from its middle, 0–1 at its edge. */
const RADIUS = 40;
const thing = (far: number) => (far > 0.93 ? [40, 20, 20] : [200, 60, 50]);

/** Where the thing is, and where it was put. */
const WAS = [100, 190];
const BY = [250, 10];
const photoAt = (x: number, y: number) => {
  const far = Math.hypot(x - WAS[0], (y - WAS[1]) * 1.6) / RADIUS;
  return far <= 1 ? thing(far) : ground(x, y);
};
const photo = picture(photoAt);
/** The photo with it there too, with `wide` pixels of the sky it was in round it. */
const moved = (wide = 0, turn = 0, larger = 1) => {
  const angle = (turn * Math.PI) / 180;
  return picture((x, y) => {
    const dx = x - WAS[0] - BY[0];
    const dy = y - WAS[1] - BY[1];
    // Longer than it is wide, so that it shows how it is turned.
    const u = (Math.cos(angle) * dx + Math.sin(angle) * dy) / larger;
    const v = (Math.cos(angle) * dy - Math.sin(angle) * dx) / larger;
    const far = Math.hypot(u, v * 1.6) / RADIUS;
    if (far <= 1) return thing(far);
    if (far <= 1 + wide / RADIUS) return [150, 190, 235];
    return photoAt(x, y);
  });
};
const way = (turn = 0, scale = 100) => ({
  byX: (BY[0] / H) * 100,
  byY: (BY[1] / H) * 100,
  scaleX: scale,
  scaleY: scale,
  turn,
});

const judged = (after: Pixels, how = way()) => {
  const landed = changedIn(after, photo);
  return qualityOf(
    after,
    laidWhere(photo, after, landed),
    withLanded(liftedOff(photo), landed, how),
  );
};

describe('what was moved', () => {
  test.each([
    ['as it was', 0, 1],
    ['turned and larger', 30, 1.4],
  ])(
    '%s, its own rim is no halo; the sky brought along with it is',
    (_, turn, larger) => {
      const how = way(turn, larger * 100);
      expect(judged(moved(0, turn, larger), how).halo).toEqual([]);
      const { halo } = judged(moved(3, turn, larger), how);
      expect(halo.length).toBeGreaterThan(0);
      // All of them about where it landed.
      for (const { area, amount } of halo) {
        expect(area.x * W).toBeGreaterThan(WAS[0] + BY[0] - 100);
        expect((area.x + area.width) * W).toBeLessThan(WAS[0] + BY[0] + 100);
        expect(amount).toBeGreaterThan(5);
      }
    },
  );

  test('each pixel is told where it came from, and none past the photo', () => {
    const landed = changedIn(moved(), photo);
    const { from } = withLanded(liftedOff(photo), landed, way());
    const middle = (WAS[1] + BY[1]) * W + WAS[0] + BY[0];
    expect(from[middle]).toBe(WAS[1] * W + WAS[0]);
    expect(from[0]).toBe(-1);
    const { from: off } = withLanded(liftedOff(photo), landed, {
      ...way(),
      byX: 2000,
    });
    expect(off.every((at) => at === -1)).toBe(true);
  });
});

describe('what was filled', () => {
  /** The meadow's right side filled, `soft` of its texture left. */
  const hole = { left: 320, top: 96, right: 448, bottom: 256 };
  const filled = new Uint8Array(W * H).map((_, p) => {
    const [x, y] = [p % W, Math.floor(p / W)];
    return x >= hole.left && x < hole.right && y >= hole.top && y < hole.bottom
      ? 1
      : 0;
  });
  const look = (
    kept: number,
    { areas }: { areas: { x: number; y: number }[] },
  ) =>
    areas.map((area) => {
      const data = new Uint8ClampedArray(BLOCK * BLOCK * 4).fill(255);
      for (let p = 0; p < BLOCK * BLOCK; p++) {
        const x = Math.round(area.x * W) + (p % BLOCK);
        const y = Math.round(area.y * H) + Math.floor(p / BLOCK);
        const inside = filled[y * W + x];
        const color = ground(x + (inside ? 7 : 0), y);
        data.set(
          inside
            ? color.map((v, c) => [70, 120, 40][c] * (1 - kept) + v * kept)
            : color,
          p * 4,
        );
      }
      return { width: BLOCK, height: BLOCK, data };
    });

  test('as rough as the meadow round it is well filled; a smudge there isn’t', () => {
    const closer = closerAt(filled, filled, { width: W, height: H });
    if (!closer) throw new Error('nowhere to look');
    expect(softFills(closer, look(1, closer), { width: W, height: H })).toEqual(
      [],
    );
    const soft = softFills(closer, look(0.2, closer), { width: W, height: H });
    expect(soft).toHaveLength(1);
    const [{ area, amount }] = soft;
    expect(area.x * W).toBeGreaterThanOrEqual(hole.left - 1);
    expect((area.x + area.width) * W).toBeLessThanOrEqual(hole.right + 1);
    expect(amount).toBeGreaterThan(10);
    expect(amount).toBeLessThan(35);
  });

  test('smooth as the sky round it is nothing lost, and too small a hole isn’t told', () => {
    const sky = new Uint8Array(W * H).map((_, p) => {
      const [x, y] = [p % W, Math.floor(p / W)];
      return x >= 64 && x < 160 && y >= 96 && y < 192 ? 1 : 0;
    });
    const closer = closerAt(sky, sky, { width: W, height: H });
    if (!closer) throw new Error('nowhere to look');
    expect(softFills(closer, look(1, closer), { width: W, height: H })).toEqual(
      [],
    );
    const speck = new Uint8Array(W * H);
    speck.fill(1, 5000, 5020);
    expect(closerAt(speck, speck, { width: W, height: H })).toBeNull();
  });
});

describe('the photos that tell what is new in it', () => {
  const step = (id: string, toolId: string, values = {}): Step =>
    ({ id, toolId, values, overrides: {}, enabled: true }) as unknown as Step;
  const document = (...steps: Step[]) =>
    ({ steps, groups: [], selection: null }) as unknown as PhotoDocument;
  const on = ({ steps }: PhotoDocument) =>
    steps.filter(({ enabled }) => enabled !== false).map(({ id }) => id);

  test('none when nothing was erased or moved', () => {
    expect(mendedOf(document(step('a', 'layer:adjust')))).toBeNull();
    const patch = step('a', 'layer:patch', { mode: 'patch' });
    expect(mendedOf(document(patch))).toBeNull();
    const off = { ...step('b', 'layer:inpaint'), enabled: false };
    expect(mendedOf(document(off))).toBeNull();
  });

  test('with it and without it, what lies over it left out, and each thing alone', () => {
    const mended = mendedOf(
      document(
        step('under', 'layer:adjust'),
        step('move', 'layer:patch', { mode: 'move', byX: 12, turn: 30 }),
        step('between', 'layer:adjust'),
        step('erase', 'layer:inpaint'),
        step('over', 'layer:adjust'),
      ),
    );
    if (!mended) throw new Error('nothing told');
    expect(on(mended.with)).toEqual(['under', 'move', 'between', 'erase']);
    expect(on(mended.without)).toEqual(['under', 'between']);
    expect(mended.landed).toHaveLength(1);
    const [{ document: alone, way: how }] = mended.landed;
    expect(on(alone)).toEqual(['under', 'move', 'between']);
    expect(alone.steps[1].values.mode).toBe('extend');
    expect(how).toMatchObject({ byX: 12, turn: 30, scaleX: 100 });
  });
});
