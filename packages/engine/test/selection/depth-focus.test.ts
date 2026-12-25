import { describe, expect, it } from 'vitest';
import { depthShare } from '../../src/filters/blur-gallery';
import { type DepthMap, depthOn, NO_DEPTH } from '../../src/selection/depth';
import {
  type DepthFocus,
  depthNear,
  focusAt,
  focusIn,
  spanOf,
} from '../../src/selection/depth-focus';

/* What a blur by depth is focused on when nobody said, and where someone pressed. */

const [WIDE, HIGH] = [96, 64];
/** Depths of a scene, by place 0–1. */
const mapOf = (
  depth: (x: number, y: number) => number,
  width = WIDE,
  height = HIGH,
): DepthMap => ({
  width,
  height,
  data: Float32Array.from({ length: width * height }, (_, i) =>
    depth(((i % width) + 0.5) / width, (Math.floor(i / width) + 0.5) / height),
  ),
});
const within = (x: number, y: number, at: number, down: number, r: number) =>
  Math.hypot(x - at, (y - down) / 1.5) < r;
/** How blurred a depth is with a focus. */
const blurred = ({ focus, range, fade }: DepthFocus, depth: number) =>
  depthShare(depth, focus, range, fade);

/** A person in the middle, 20–45 deep as people are; grass before them, a wall behind. */
const person = mapOf((x, y) =>
  within(x, y, 0.5, 0.5, 0.18) ? 20 + 25 * y : y > 0.94 ? 0 : 80 + 20 * (1 - y),
);

describe('with nothing said', () => {
  it('all of the person toward the middle is in focus, and what is behind isn’t', () => {
    const focus = focusIn(person);
    for (const depth of [28, 32, 36]) expect(blurred(focus, depth)).toBe(0);
    expect(blurred(focus, 95)).toBeGreaterThan(0.95);
  });

  it('it is at least fifteen of a hundred deep, and has a transition of thirty', () => {
    const flat = focusIn(
      mapOf((x, y) => (within(x, y, 0.5, 0.5, 0.2) ? 10 : 100)),
    );
    expect(flat.range).toBeGreaterThanOrEqual(13);
    expect(flat.fade / flat.range).toBeCloseTo(2, 1);
  });

  it('of a photo cropped to one side, who is left is, and the far side is blurred', () => {
    // Someone near on the left; someone small further off on the right.
    const two = mapOf((x, y) =>
      within(x, y, 0.25, 0.5, 0.2)
        ? 5
        : within(x, y, 0.8, 0.5, 0.08)
          ? 60
          : 80 + 20 * (1 - y),
    );
    expect(blurred(focusIn(two), 60)).toBeGreaterThan(0.5);
    // The right 40 % of it.
    const crop = depthOn(two, [0.4, 0, 0.6, 0, 1, 0, 0, 0, 1], {
      width: 60,
      height: 64,
    });
    const focus = focusIn(crop);
    expect(blurred(focus, 60)).toBe(0);
    expect(blurred(focus, 98)).toBeGreaterThan(0.9);
    // Its reach and its transition are of the depth that shows: 60 to 100.
    expect(focus.range).toBeLessThan(10);
    expect(focus.fade).toBeCloseTo(12, 0);
  });

  it('what is past the photo counts for nothing', () => {
    const past = mapOf((x, y) =>
      x < 0.3 ? NO_DEPTH : within(x, y, 0.6, 0.5, 0.18) ? 30 : 90,
    );
    expect(blurred(focusIn(past), 30)).toBe(0);
    expect(spanOf(past)).toEqual({ near: 30, far: 90 });
  });
});

describe('a box drawn round something', () => {
  /** A fence of posts before a wall, a ball beside it. */
  const fence = mapOf((x, y) =>
    within(x, y, 0.8, 0.5, 0.1)
      ? 50
      : x < 0.6 && Math.floor(x * 20) % 2
        ? 20
        : 95,
  );

  it('focuses on it, not on what is seen between its parts', () => {
    const focus = focusIn(fence, { x: 0.05, y: 0.1, width: 0.5, height: 0.8 });
    expect(blurred(focus, 20)).toBe(0);
    expect(blurred(focus, 95)).toBeGreaterThan(0.9);
  });

  it('focuses on what is alone in it, though something nearer is beside it', () => {
    const focus = focusIn(fence, {
      x: 0.74,
      y: 0.42,
      width: 0.12,
      height: 0.16,
    });
    expect(blurred(focus, 50)).toBe(0);
    expect(blurred(focus, 95)).toBeGreaterThan(0.9);
  });
});

describe('a press', () => {
  const now = { focus: 32, range: 15, fade: 30 };

  it('focuses there, as deep as it was', () => {
    const depth = depthNear(person, { x: 0.05, y: 0.05 }) as number;
    expect(depth).toBeGreaterThan(95);
    expect(focusAt(person, now, depth)).toEqual({
      ...now,
      focus: Math.round(depth * 100) / 100,
    });
  });

  it('is the middle of the cells round it: one that is off is not it', () => {
    const odd = mapOf(() => 40);
    odd.data[32 * WIDE + 48] = 90;
    expect(depthNear(odd, { x: 0.505, y: 0.505 })).toBe(40);
    expect(
      depthNear(
        mapOf(() => NO_DEPTH),
        { x: 0.5, y: 0.5 },
      ),
    ).toBeNull();
  });

  it('with ⇧ has both in focus, what was and what is pressed', () => {
    const wide = focusAt(person, now, 70, true);
    for (const depth of [17, 32, 47, 69.5, 70, 70.5]) {
      expect(blurred(wide, depth)).toBe(0);
    }
    // In what is in focus already it changes nothing.
    expect(focusAt(person, now, 30, true)).toEqual(now);
  });

  it('is never of no depth at all', () => {
    expect(focusAt(person, { ...now, range: 0 }, 50).range).toBeGreaterThan(1);
  });
});
