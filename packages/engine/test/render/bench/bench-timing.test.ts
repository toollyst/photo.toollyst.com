import { describe, expect, it } from 'vitest';

import { timeRuns, timingOf } from '../../../src/render/bench/bench-timing';

/*
 * The G5 bench's numbers (docs/high-bit-pipeline.md §4): a run's times
 * summed up as their median and spread, and the runs timed after a
 * warm-up that isn't counted.
 */

describe('timingOf', () => {
  it('takes the middle time of an odd number of runs', () => {
    expect(timingOf([30, 10, 20])).toEqual({
      median: 20,
      min: 10,
      max: 30,
      mean: 20,
      runs: 3,
      ms: [30, 10, 20],
    });
  });

  it('takes the mean of the two middle times of an even number', () => {
    expect(timingOf([4, 1, 3, 2]).median).toBe(2.5);
  });

  it('rounds to a tenth of a millisecond, the median from the exact times', () => {
    const timing = timingOf([1.04, 1.06, 9.99]);
    expect(timing.ms).toEqual([1, 1.1, 10]);
    expect(timing.median).toBe(1.1);
    expect(timing.mean).toBe(4);
  });

  it('is not thrown off by one slow run', () => {
    expect(timingOf([5, 5, 5, 5, 500]).median).toBe(5);
  });

  it('says so when there is nothing to sum up', () => {
    expect(() => timingOf([])).toThrow(/no runs/);
  });
});

describe('timeRuns', () => {
  /** A clock that moves by the next of `steps` each time a run ends. */
  function clock(steps: number[]) {
    let at = 0;
    let started = false;
    return {
      now: () => {
        if (started) at += steps.shift() ?? 0;
        started = !started;
        return at;
      },
    };
  }

  it('leaves the warm-up out', async () => {
    const calls: number[] = [];
    const { now } = clock([1000, 10, 20, 30]);
    const timing = await timeRuns(
      async (run) => {
        calls.push(run);
      },
      { runs: 3, warmups: 1, now },
    );
    expect(calls).toEqual([-1, 0, 1, 2]);
    expect(timing.ms).toEqual([10, 20, 30]);
    expect(timing.median).toBe(20);
  });

  it('lets go of what a run made after it, outside its time', async () => {
    const order: string[] = [];
    const { now } = clock([5, 7]);
    const timing = await timeRuns(
      async () => {
        order.push('run');
      },
      {
        runs: 2,
        warmups: 0,
        now,
        after: async () => {
          order.push('after');
        },
      },
    );
    expect(order).toEqual(['run', 'after', 'run', 'after']);
    expect(timing.ms).toEqual([5, 7]);
  });

  it('times one run when the warm-up alone took `enough`', async () => {
    const calls: number[] = [];
    const { now } = clock([9000, 8000, 7000, 7500]);
    const timing = await timeRuns(
      async (run) => {
        calls.push(run);
      },
      { runs: 3, warmups: 1, now, enough: 5000 },
    );
    expect(calls).toEqual([-1, 0]);
    expect(timing.ms).toEqual([8000]);
    expect(timing.runs).toBe(1);
  });

  it('times every run when the warm-up was quicker than `enough`', async () => {
    const { now } = clock([4000, 10, 20, 30]);
    const timing = await timeRuns(async () => {}, {
      runs: 3,
      warmups: 1,
      now,
      enough: 5000,
    });
    expect(timing.ms).toEqual([10, 20, 30]);
  });

  it('runs at least once', async () => {
    const { now } = clock([3]);
    const timing = await timeRuns(async () => {}, {
      runs: 0,
      warmups: 0,
      now,
    });
    expect(timing.runs).toBe(1);
  });
});
