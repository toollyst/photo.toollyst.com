/*
 * Timing for tests that keep work in proportion to the document (the
 * 30,000-layer budget): CPU time, which a machine busy with other work
 * hardly moves, where the wall clock would.
 */

type CpuUsage = { user: number; system: number };
const host = globalThis as { process?: { cpuUsage?: () => CpuUsage } };

/** This process's CPU time so far, in ms; the wall clock where there is none. */
function cpuNow(): number {
  const usage = host.process?.cpuUsage?.();
  return usage ? (usage.user + usage.system) / 1000 : performance.now();
}

/** The least time of `times` runs of `run`, in ms. */
export async function fastestOf(
  run: () => unknown,
  times = 3,
): Promise<number> {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < times; i++) {
    const start = cpuNow();
    await run();
    best = Math.min(best, cpuNow() - start);
  }
  return best;
}

/**
 * The most `run` on ten times the layers may take, from its time on one
 * tenth: ten times as long, and a few times more for the garbage collector,
 * never the hundred times that work comparing each layer with every other
 * takes. `floor` keeps a tiny time from making the bound tiny.
 */
export const tenfoldBound = (small: number, floor = 25) =>
  Math.max(small, floor) * 40;
