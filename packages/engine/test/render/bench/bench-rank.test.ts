import { describe, expect, it } from 'vitest';
import {
  isStep,
  RANK_PICTURES,
  type RankPicture,
  rankedSteps,
  rankRows,
  stepOf,
} from '../../../src/render/bench/bench-rank';

/*
 * What the rank filter is held to (`render/bench/bench-rank.ts`): its steps are
 * those the shader counts, and the CPU's rank of a window is the one its
 * values put in order give.
 */

/** The step at place `target` of each window's put in order, nothing kept from one to the next. */
function sorted(
  steps: Float64Array,
  width: number,
  height: number,
  radius: number,
  target: number,
) {
  const held = (at: number, size: number) =>
    Math.max(0, Math.min(size - 1, at));
  return Float64Array.from(steps, (_, i) => {
    const [x, y] = [i % width, Math.floor(i / width)];
    const window: number[] = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        window.push(steps[held(y + dy, height) * width + held(x + dx, width)]);
      }
    }
    return window.sort((a, b) => a - b)[target];
  });
}

const stepsOf = (name: RankPicture, width: number, height: number) =>
  Float64Array.from({ length: width * height }, (_, i) =>
    stepOf(rankRows(name, width, 0, height)[i * 4]),
  );

describe('the rank filter’s reference', () => {
  it('counts whole levels as sixteen steps, half a step to the even one', () => {
    expect(stepOf(1)).toBe(4080);
    expect(stepOf(1 / 255)).toBe(16);
    expect([1 / 32, 3 / 32, 7 / 32, -1 / 32].map(stepOf)).toEqual([
      128, 382, 892, -128,
    ]);
    expect(stepOf(65504)).toBe(267256320);
    expect([stepOf(1e6), stepOf(-1e6)]).toEqual([2e9, -2e9]);
  });

  it('is the window’s values put in order', () => {
    for (const [name, width, height, radius] of [
      ['photo', 23, 17, 2],
      ['salt', 19, 21, 3],
      ['past', 31, 9, 5],
      ['million', 40, 30, 4],
      // Smaller than the window.
      ['photo', 1, 1, 3],
      ['photo', 1, 20, 2],
      ['checks', 7, 5, 6],
    ] as const) {
      const steps = stepsOf(name, width, height);
      const all = (2 * radius + 1) ** 2;
      for (const target of [all >> 1, 1, all - 2]) {
        expect(
          rankedSteps(steps, width, height, radius, target),
          `${name} ${width}×${height}, ${radius} px, place ${target}`,
        ).toEqual(sorted(steps, width, height, radius, target));
      }
    }
  });

  it('tells a step from the next, and white’s float from its neighbours’', () => {
    expect(isStep(Math.fround(2041 / 4080), 2041)).toBe(true);
    expect(isStep(Math.fround(2042 / 4080), 2041)).toBe(false);
    expect(isStep(0, 382)).toBe(false);
    expect(isStep(65504, 267256320)).toBe(true);
    expect(isStep(65000, 267256320)).toBe(false);
  });

  it('draws the same picture whole or a band at a time', () => {
    for (const name of Object.keys(RANK_PICTURES) as RankPicture[]) {
      const whole = rankRows(name, 90, 0, 60);
      expect(rankRows(name, 90, 37, 5), name).toEqual(
        whole.slice(37 * 90 * 4, 42 * 90 * 4),
      );
    }
  });
});
