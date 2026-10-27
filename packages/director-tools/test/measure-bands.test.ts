import { describe, expect, test } from 'vitest';

import { type Plan, runPlan } from '../src/check/runner';
import { readingOf } from '../src/check/scales';
import { TASKS } from '../src/check/tasks';

/** The same numbers every run. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A picture of texture and grain, some pixels clipped and some under half opaque. */
function picture(width: number, height: number, seed: number) {
  const next = random(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const v =
        110 +
        40 * Math.sin(x / 9 + y / 23) +
        25 * Math.cos(x / 4 - y / 7) +
        (next() - 0.5) * 16;
      data[i] = x % 41 === 3 ? 255 : v;
      data[i + 1] = v + 8;
      data[i + 2] = v - 12;
      data[i + 3] = (x * 7 + y * 3) % 61 === 0 ? 40 : 255;
    }
  }
  return { width, height, data };
}

/** The bytes of each array, so equal means equal to the bit. */
const bytes = (value: unknown): unknown =>
  ArrayBuffer.isView(value)
    ? Array.from(
        new Uint8Array(value.buffer, value.byteOffset, value.byteLength),
      )
    : value;

/** Runs `plan` on this thread, checking each batch's task is the one its name gives a worker. */
function runChecked<T>(plan: Plan<T>): T {
  let step = plan.next();
  while (!step.done) {
    const { task, run, jobs } = step.value;
    expect(TASKS[task]).toBe(run);
    step = plan.next(
      jobs.map((job) => (run as (job: unknown) => unknown)(job)),
    );
  }
  return step.value;
}

describe('a reading cut into bands', () => {
  test('is the same to the bit at 1, 2, 3 and 7 bands, the whole picture and a crop', () => {
    for (const [width, height, seed] of [
      [203, 157, 1],
      [97, 301, 2],
      [64, 33, 3],
    ]) {
      const pic = picture(width, height, seed);
      const crop = { x: 32, y: 32, width: width - 40, height: height - 37 };
      for (const box of crop.height > 0 ? [undefined, crop] : [undefined]) {
        const read = (bands: number) => {
          const reading = readingOf(pic, box, { bands, shared: false });
          const pixels = runChecked(reading.plans.pixels());
          const half = runChecked(reading.plans.half());
          return {
            light: bytes(pixels.light),
            seen: bytes(pixels.seen),
            readable: bytes(pixels.readable),
            half: bytes(half.values),
            share: bytes(half.share),
            all: half.all,
            flat: bytes(runChecked(reading.plans.flat())),
            fine: bytes(runChecked(reading.plans.bands()).fine),
            middle: bytes(reading.bands().middle),
          };
        };
        const one = read(1);
        for (const bands of [2, 3, 7]) expect(read(bands)).toEqual(one);
      }
    }
  });

  test('all seen, its blurs weigh nothing, and are the same too', () => {
    const pic = picture(150, 130, 4);
    for (let i = 3; i < pic.data.length; i += 4) pic.data[i] = 255;
    const read = (bands: number) => {
      const reading = readingOf(pic, undefined, { bands, shared: false });
      expect(reading.onlySeen()).toBeUndefined();
      return [reading.flat(), reading.bands().fine, reading.bands().middle].map(
        bytes,
      );
    };
    const one = read(1);
    for (const bands of [2, 3, 7]) expect(read(bands)).toEqual(one);
  });

  test('the same plan, run again, is not worked out twice', () => {
    const reading = readingOf(picture(40, 40, 5));
    expect(reading.flat()).toBe(runPlan(reading.plans.flat()));
  });
});
