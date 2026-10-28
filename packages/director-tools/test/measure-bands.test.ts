import { afterAll, describe, expect, test } from 'vitest';

import {
  blockKindRows,
  blockMeanRows,
  detailMatch,
  detailMatchOn,
  detailWholePlan,
  neighbourRows,
} from '../src/check/detail';
import { lineBreaks, lineBreaksOn, linesPlan } from '../src/check/lines';
import { noiseMatch, noiseMatchOn } from '../src/check/noise';
import {
  type Cut,
  type Plan,
  putBack,
  type Runner,
  rangesOf,
  runJob,
  runPlan,
  STRIP,
  sendable,
  type Task,
  WHOLE,
} from '../src/check/runner';
import { growPlan, partReading, readingOf, ringOf } from '../src/check/scales';
import { ALL_TASKS, TASKS } from '../src/check/tasks';
import {
  stepRows,
  stripSteps,
  tellsPlan,
  windowLeads,
} from '../src/check/tells';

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

/** The cuts a plan is held to one band at: 2, 3 and 7 bands, on shared memory and not. */
const CUTS: Cut[] = [2, 3, 7].flatMap((bands) =>
  [false, true].map((shared) => ({ bands, shared })),
);

/** A copy of `value` with every array its own, none on shared memory; an array in two places still one. */
function unshared(
  value: unknown,
  copies = new Map<unknown, unknown>(),
): unknown {
  if (copies.has(value)) return copies.get(value);
  let copy: unknown = value;
  if (ArrayBuffer.isView(value)) {
    const kind = value.constructor as new (from: unknown) => unknown;
    copy = new kind(value);
  } else if (Array.isArray(value)) {
    copy = value.map((each) => unshared(each, copies));
  } else if (value && typeof value === 'object') {
    copy = Object.fromEntries(
      Object.entries(value).map(([key, each]) => [key, unshared(each, copies)]),
    );
  } else return value;
  copies.set(value, copy);
  return copy;
}

/** Where (by path) the arrays of two jobs differ, to the bit. */
function differences(a: unknown, b: unknown, path = 'job'): string[] {
  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    const x = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const y = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    if (x.length !== y.length) return [path];
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return [path];
    return [];
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return Object.keys(a).flatMap((key) =>
      differences(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        `${path}.${key}`,
      ),
    );
  }
  return [];
}

/** Each value in `value`, its arrays as their bytes, so equal means equal to the bit. */
const deepBytes = (value: unknown): unknown =>
  ArrayBuffer.isView(value)
    ? bytes(value)
    : Array.isArray(value)
      ? value.map(deepBytes)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value).map(([key, each]) => [key, deepBytes(each)]),
          )
        : value;

/** A part of an array as `sendable` sends it. */
type SentPart = {
  values: Float32Array;
  start: number;
  length: number;
  count: number;
  step: number;
};
/**
 * `job` as a worker would get it (`sendable`), each array sent in parts
 * made its full length with all it is not sent poisoned (NaN, or bytes
 * 0xA5), what the task writes of it zero, then its parts in place; every
 * other array a copy of its own (shared memory too, so running it changes
 * nothing of `job`). A task that reads what it does not say it reads
 * reads the poison.
 */
function poisoned(task: Task<never>, job: unknown): unknown {
  const made = new Map<unknown, unknown>();
  const sparse: [Float32Array, SentPart[]][] = [];
  const rebuilt = (value: unknown): unknown => {
    if (made.has(value)) return made.get(value);
    let out: unknown = value;
    if (ArrayBuffer.isView(value)) {
      const kind = value.constructor as new (from: unknown) => unknown;
      out = new kind(value);
    } else if (
      value &&
      typeof value === 'object' &&
      typeof (value as { sparse?: unknown }).sparse === 'string'
    ) {
      const {
        sparse: name,
        length,
        parts,
      } = value as {
        sparse: string;
        length: number;
        parts: SentPart[];
      };
      const kind = (globalThis as unknown as Record<string, unknown>)[
        name
      ] as new (
        length: number,
      ) => Float32Array;
      const array = new kind(length);
      if (name.startsWith('Float')) array.fill(Number.NaN);
      else new Uint8Array(array.buffer).fill(0xa5);
      sparse.push([array, parts]);
      out = array;
    } else if (Array.isArray(value)) out = value.map(rebuilt);
    else if (value && typeof value === 'object') {
      out = Object.fromEntries(
        Object.entries(value).map(([key, each]) => [key, rebuilt(each)]),
      );
    }
    made.set(value, out);
    return out;
  };
  const poisonedJob = rebuilt(sendable(task, job));
  const filled = new Set<unknown>(sparse.map(([array]) => array));
  for (const { array, start, length, count, step } of task.writes(
    poisonedJob as never,
  )) {
    if (!filled.has(array)) continue;
    for (let i = 0; i < count; i++) {
      const at = start + i * step;
      (array as Float32Array).fill(0, at, at + length);
    }
  }
  for (const [array, parts] of sparse) {
    for (const { values, start, length, count, step } of parts) {
      for (let i = 0; i < count; i++) {
        array.set(
          values.subarray(i * length, (i + 1) * length),
          start + i * step,
        );
      }
    }
  }
  return poisonedJob;
}

/** The values of each part `task` writes of `job`, to the bit. */
const writtenOf = (task: Task<never>, job: unknown) =>
  task
    .writes(job as never)
    .map(({ array, start, length, count, step }) =>
      Array.from({ length: count }, (_, i) =>
        bytes(array.subarray(start + i * step, start + i * step + length)),
      ),
    );

/** The tasks the plans here ran. */
const ran = new Set<string>();

/**
 * `job` done as a worker does it (on its own copy, shared memory still
 * shared; what it wrote handed back and put in place), its task the one
 * its name gives a worker; and done again here on a copy with all its
 * arrays its own, every array then the same and what each returned the
 * same: a write a task does not say it does shows. Done once more with
 * what it is not sent poisoned (`poisoned`), what it writes and returns
 * the same again: a read it does not say it does shows. What it returned.
 */
function checked(task: Task<never>, job: unknown): unknown {
  expect(TASKS[task.name]).toBe(task);
  ran.add(task.name);
  const direct = unshared(job);
  const blind = poisoned(task, job);
  const sent = structuredClone(sendable(task, job));
  const result = putBack(task, job, runJob(task, sent));
  const directly = task.run(direct as never);
  expect(differences(job, direct), task.name).toEqual([]);
  expect(deepBytes(result), task.name).toEqual(deepBytes(directly));
  const unread = task.run(blind as never);
  expect(writtenOf(task, blind), task.name).toEqual(writtenOf(task, direct));
  expect(deepBytes(unread), task.name).toEqual(deepBytes(directly));
  return result;
}

/** Runs `plan` on this thread, each job `checked`. */
function runChecked<T>(plan: Plan<T>): T {
  let step = plan.next();
  while (!step.done) {
    const { task, jobs } = step.value;
    step = plan.next(jobs.map((job) => checked(task, job)));
  }
  return step.value;
}

afterAll(() => {
  // Every task was run by a plan here.
  expect(Object.keys(TASKS).filter((name) => !ran.has(name))).toEqual([]);
});

test('every task has a name of its own', () => {
  const names = ALL_TASKS.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
});

describe('a reading cut into bands', () => {
  test('bands not a whole number of one or more are one, and a part’s measures as on one thread', async () => {
    for (const bands of [Number.NaN, 0, -2, 0.5]) {
      expect(rangesOf(100, bands, STRIP)).toEqual([[0, 100]]);
    }
    expect(rangesOf(100, 2.7, STRIP)).toEqual(rangesOf(100, 2, STRIP));
    const pic = picture(120, 100, 8);
    const part = Uint8Array.from({ length: 120 * 100 }, (_, p) =>
      ((p % 120) - 60) ** 2 + (Math.floor(p / 120) - 50) ** 2 < 25 ** 2
        ? 255
        : 0,
    );
    expect(await noiseMatchOn(pic, part, here(Number.NaN))).toEqual(
      noiseMatch(pic, part),
    );
  });

  test('is the same to the bit at 1, 2, 3 and 7 bands, the whole picture and a crop', () => {
    for (const [width, height, seed] of [
      [203, 157, 1],
      [97, 301, 2],
      [64, 33, 3],
    ]) {
      const pic = picture(width, height, seed);
      const crop = { x: 32, y: 32, width: width - 40, height: height - 37 };
      for (const box of crop.height > 0 ? [undefined, crop] : [undefined]) {
        const read = (cut: Cut) => {
          const reading = readingOf(pic, box, cut);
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
        const one = read(WHOLE);
        for (const cut of CUTS) expect(read(cut)).toEqual(one);
      }
    }
  });

  test('all seen, its blurs weigh nothing, and are the same too', () => {
    const pic = picture(150, 130, 4);
    for (let i = 3; i < pic.data.length; i += 4) pic.data[i] = 255;
    const read = (cut: Cut) => {
      const reading = readingOf(pic, undefined, cut);
      expect(reading.onlySeen()).toBeUndefined();
      return [reading.flat(), reading.bands().fine, reading.bands().middle].map(
        bytes,
      );
    };
    const one = read(WHOLE);
    for (const cut of CUTS) expect(read(cut)).toEqual(one);
  });

  test('the same plan, run again, is not worked out twice', () => {
    const reading = readingOf(picture(40, 40, 5));
    expect(reading.flat()).toBe(runPlan(reading.plans.flat()));
  });
});

/** A picture with a JPEG-like grid: each 8 px cell up to 4 levels off, over a soft texture and grain, a few pixels clipped or under half opaque. */
function gridded(width: number, height: number, seed: number) {
  const next = random(seed);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell =
        (Math.imul((x >> 3) + 1, 73856093) ^
          Math.imul((y >> 3) + 1, 19349663)) >>>
        0;
      const v =
        110 +
        30 * Math.sin(x / 9 + y / 23) +
        (next() - 0.5) * 9 +
        (cell % 9) -
        4;
      const i = (y * width + x) * 4;
      data[i] = (x * 13 + y * 5) % 211 === 0 ? 255 : v;
      data[i + 1] = v + 8;
      data[i + 2] = v - 12;
      data[i + 3] = (x * 7 + y * 3) % 173 === 0 ? 40 : 255;
    }
  }
  return { width, height, data };
}

describe('the tells cut into bands', () => {
  test('are the same at 1, 2, 3 and 7 bands', () => {
    const pic = gridded(600, 450, 6);
    const kinds = Uint16Array.from({ length: 600 * 450 }, (_, p) =>
      p % 600 < 300 ? 1 : 2,
    );
    const read = (cut: Cut) => {
      const reading = readingOf(pic, undefined, cut);
      return runChecked(tellsPlan(reading, kinds));
    };
    const one = read(WHOLE);
    expect(one.grid).not.toBeNull();
    expect(one.gridJudged).toBeGreaterThan(0);
    for (const cut of CUTS) expect(read(cut)).toEqual(one);
  });

  test('so are the steps, the grid’s lists and the windows’ leads, to the bit', () => {
    const pic = gridded(600, 450, 7);
    const reading = readingOf(pic);
    const { width, height } = pic;
    const columns = Math.ceil(width / 32);
    const rows = Math.ceil(height / 32);
    const steps = (bands: number) => {
      const across = new Float32Array(Math.ceil(height / 8) * width);
      const down = new Float32Array(height * Math.ceil(width / 8));
      const noise = new Float32Array(columns * rows);
      const bright = new Float32Array(columns * rows);
      for (const [from, to] of rangesOf(height, bands, STRIP)) {
        stepRows({
          light: reading.light(),
          ok: reading.readable(),
          flat: reading.flat(),
          width,
          height,
          columns,
          across,
          down,
          noise,
          bright,
          from,
          to,
        });
      }
      return { across, down, noise, bright };
    };
    const whole = steps(1);
    for (const bands of [2, 3, 7]) {
      const cut = steps(bands);
      for (const name of ['across', 'down', 'noise', 'bright'] as const) {
        expect(bytes(cut[name])).toEqual(bytes(whole[name]));
      }
    }
    const segments = {
      across: whole.across,
      down: whole.down,
      bands: Math.ceil(height / 8),
      cells: Math.ceil(width / 8),
    };
    const strips = Math.ceil(segments.bands / 4);
    const lists = (bands: number) => {
      const parts = rangesOf(strips, bands).map(([from, to]) =>
        stripSteps({ segments, width, height, from, to }),
      );
      return [0, 1].map((w) => ({
        sums: parts.flatMap((part) => [...part[w].sums]),
        many: parts.reduce((sum, part) => sum + part[w].many, 0),
        lists: Array.from({ length: 8 }, (_, phase) =>
          parts.flatMap((part) => [...part[w].lists[phase]]),
        ),
      }));
    };
    const leads = (bands: number) =>
      rangesOf(9 * 7, bands).flatMap(([from, to]) => [
        ...windowLeads({
          segments,
          width,
          height,
          px: 0,
          py: 0,
          columns: 9,
          from,
          to,
        }),
      ]);
    for (const bands of [2, 3, 7]) {
      expect(lists(bands)).toEqual(lists(1));
      expect(leads(bands)).toEqual(leads(1));
    }
  });
});

describe('the detail of a whole picture cut into bands', () => {
  // Texture with a quieter patch (its grain and clumps smoothed away),
  // three kinds in stripes, some pixels left out.
  const width = 420;
  const height = 300;
  const pic = picture(width, height, 8);
  for (let y = 120; y < 200; y++) {
    for (let x = 150; x < 260; x++) {
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) pic.data[i + c] = 120 + 8 * c;
    }
  }
  const kinds = Uint16Array.from(
    { length: width * height },
    (_, p) => Math.floor((p % width) / 150) + 3 * Math.floor(p / width / 160),
  );

  test('is the same at 1, 2, 3 and 7 bands', () => {
    const read = (cut: Cut) =>
      runChecked(detailWholePlan(readingOf(pic, undefined, cut), kinds));
    const one = read(WHOLE);
    expect(one.middle.weak.length + one.fine.weak.length).toBeGreaterThan(0);
    for (const cut of CUTS) expect(read(cut)).toEqual(one);
  });

  test('so are the blocks’ kinds, means and judgements, to the bit', () => {
    const reading = readingOf(pic);
    const seen = reading.seen();
    const half = reading.half();
    const bands = reading.bands();
    const passes = (cut: number) => {
      const fine = new Int32Array(
        Math.ceil(width / 16) * Math.ceil(height / 16),
      );
      const middle = new Int32Array(
        Math.ceil(width / 32) * Math.ceil(height / 32),
      );
      for (const [from, to] of rangesOf(height, cut, STRIP)) {
        blockKindRows({ kinds, seen, width, height, fine, middle, from, to });
      }
      const sizes = [
        { values: bands.fine, shift: 0, rowWidth: width, side: 16, kind: fine },
        {
          values: bands.middle,
          shift: 1,
          rowWidth: bands.middleWidth,
          side: 32,
          kind: middle,
        },
      ];
      return [
        bytes(fine),
        bytes(middle),
        ...sizes.flatMap(({ kind, ...size }) => {
          const columns = Math.ceil(width / size.side);
          const rows = Math.ceil(height / size.side);
          const energy = new Float32Array(columns * rows);
          for (const [from, to] of rangesOf(height, cut, STRIP)) {
            blockMeanRows({
              ...size,
              weights: size.shift ? half.share : half.all ? undefined : seen,
              width,
              height,
              energy,
              from,
              to,
            });
          }
          const weak = new Float32Array(columns * rows);
          for (const [from, to] of rangesOf(rows, cut)) {
            neighbourRows({
              energy,
              kind,
              columns,
              rows,
              far: 6,
              stride: 2,
              weak,
              from,
              to,
            });
          }
          return [bytes(energy), bytes(weak)];
        }),
      ];
    };
    const one = passes(1);
    for (const cut of [2, 3, 7]) expect(passes(cut)).toEqual(one);
  });
});

/** A runner that runs each batch here as workers would (`asWorker`). */
const here = (bands: number, shared = false): Runner => ({
  bands,
  shared,
  // Each job as a worker gets it and does it.
  map: async (task, jobs) =>
    jobs.map((sent) => runJob(TASKS[task], structuredClone(sent))),
});

describe('a part’s measures cut into bands', () => {
  // A part 120 px across in a 360 × 330 picture, with a line through it
  // shifted, a quieter patch in it, and some pixels left out.
  const width = 360;
  const height = 330;
  const pic = picture(width, height, 9);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const across = y - 0.3 * x - 100 - (x > 180 ? 3 : 0);
      if (Math.abs(across) < 1.6) {
        const i = (y * width + x) * 4;
        pic.data.set([30, 30, 30], i);
      }
      if ((x - 190) ** 2 + (y - 170) ** 2 < 30 ** 2) {
        const i = (y * width + x) * 4;
        pic.data.set([130, 138, 118], i);
      }
    }
  }
  const part = Uint8Array.from({ length: width * height }, (_, p) =>
    ((p % width) - 180) ** 2 + (Math.floor(p / width) - 170) ** 2 < 60 ** 2
      ? 255
      : 0,
  );
  const before = picture(width, height, 9);

  test('give what they give on one thread, at 1, 2, 3 and 7 bands', async () => {
    const one = {
      lines: lineBreaks(pic, part),
      noise: noiseMatch(pic, part),
      detail: detailMatch(pic, { part, before }),
    };
    expect(one.lines).not.toEqual([]);
    for (const { bands, shared } of [WHOLE, ...CUTS]) {
      const runner = here(bands, shared);
      expect({
        lines: await lineBreaksOn(pic, part, runner),
        noise: await noiseMatchOn(pic, part, runner),
        detail: await detailMatchOn(pic, { part, before }, runner),
      }).toEqual(one);
    }
  });

  test('its lines, each pass as a worker does it, as on one thread', () => {
    const one = lineBreaks(pic, part);
    for (const cut of CUTS) {
      const around = partReading(pic, part, cut);
      expect(around && runChecked(linesPlan(around, pic))).toEqual(one);
    }
  });

  test('and the ring round it is the same to the bit', () => {
    const ring = (cut: Cut) =>
      bytes(runChecked(growPlan(part, width, height, 20, cut, part)));
    for (const cut of CUTS) expect(ring(cut)).toEqual(ring(WHOLE));
    expect(ring(WHOLE)).toEqual(bytes(ringOf(part, width, height, 20)));
  });
});
