/*
 * The G5 bench's times (docs/high-bit-pipeline.md §4): runs timed after a
 * warm-up that isn't counted (it compiles shaders, loads what a layer
 * needs, fills the texture pool), summed up by their median, which one
 * slow run doesn't move. Pure.
 */

/** Runs' times in milliseconds, to a tenth. */
export type Timing = {
  median: number;
  min: number;
  max: number;
  mean: number;
  runs: number;
  /** Each run's time, in the order run. */
  ms: number[];
};

const tenth = (ms: number) => Math.round(ms * 10) / 10;

/** The runs' times summed up: their median (the two middle ones' mean for an even count), least, most and mean. */
export function timingOf(ms: readonly number[]): Timing {
  if (!ms.length) throw new Error('There are no runs to sum up.');
  const sorted = [...ms].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  const median =
    sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  return {
    median: tenth(median),
    min: tenth(sorted[0]),
    max: tenth(sorted[sorted.length - 1]),
    mean: tenth(ms.reduce((sum, each) => sum + each, 0) / ms.length),
    runs: ms.length,
    ms: ms.map(tenth),
  };
}

/**
 * Times `run` `runs` times (at least once) after `warmups` runs that
 * aren't counted (run numbers below 0). `run` waits for its work to be
 * done (a GPU queue's too); `after` lets go of what it made, outside its
 * time. When the warm-ups alone took `enough` ms or more, one run is
 * timed: a median of several seconds-long runs costs the bench minutes
 * and says no more.
 */
export async function timeRuns<T>(
  run: (index: number) => Promise<T>,
  {
    runs,
    warmups = 1,
    now = () => performance.now(),
    after,
    enough = Number.POSITIVE_INFINITY,
  }: {
    runs: number;
    warmups?: number;
    now?: () => number;
    after?: (made: T) => unknown;
    enough?: number;
  },
): Promise<Timing> {
  const ms: number[] = [];
  let count = Math.max(1, runs);
  let warming = 0;
  for (let index = -warmups; index < count; index++) {
    const start = now();
    const made = await run(index);
    const end = now();
    if (index >= 0) ms.push(end - start);
    else warming += end - start;
    if (index === -1 && warming >= enough) count = 1;
    await after?.(made);
  }
  return timingOf(ms);
}
