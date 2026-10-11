/**
 * Work the person started that closing the window would cut short: a file
 * being exported, layers being merged. The leave guard asks before the
 * window goes while one runs.
 */
export type LeaveHold = 'export' | 'bake';

const holds = new Map<symbol, LeaveHold>();

/** Runs `work`, holding the window open for it until it ends. */
export async function holdingLeave<T>(
  kind: LeaveHold,
  work: () => Promise<T>,
): Promise<T> {
  const key = Symbol(kind);
  holds.set(key, kind);
  try {
    return await work();
  } finally {
    holds.delete(key);
  }
}

/** What runs now that leaving would cut short. */
export const leaveHolds = (): LeaveHold[] => [...holds.values()];
