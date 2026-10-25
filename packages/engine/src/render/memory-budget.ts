/*
 * The render worker's one memory budget (high-bit-pipeline.md §3, the user
 * 2026-10-24: "Photoshop's way, 70 % of RAM and the disk"): a share of the
 * machine's memory that the cached pixels, the GPU's kept pictures and its
 * kept tables all count in. Past it, the least recently used pixels go to
 * the disk's scratch (`cache.ts`). The share is a setting (70 % unless
 * the person changes it).
 */

/** The share of the machine's memory the engine keeps, unless set. */
export const MEMORY_PERCENT = 70;

/** Bytes the engine may keep of `ram`: `percent` of it (70 when unset or not a share). */
export function memoryBudgetOf(
  ram: number,
  percent: number = MEMORY_PERCENT,
): number {
  const share =
    Number.isFinite(percent) && percent > 0 && percent <= 100
      ? percent
      : MEMORY_PERCENT;
  return Math.floor((ram * share) / 100);
}

/** The budget the worker keeps to now (the client sets it from the machine's memory). */
let current = 1024 * 1024 * 1024;

/** Bytes the engine may keep now: what layers that hold many shots at once check against. */
export const memoryBudget = () => current;

/** Sets the budget (`cache.ts`'s `setMemoryBudget`, which also trims to it). */
export function keepMemoryBudget(bytes: number) {
  current = bytes;
}

/** Bytes work past memory holds while it runs (`stack/spilled.ts`'s pools), outside the cache. */
let working = 0;
let onWorking: (() => void) | null = null;

/** What work past memory holds now: it counts in the budget, so the cache makes room for it. */
export const workingBytes = () => working;

/** Counts a change in what work past memory holds (a pool's `told`). */
export function holdWorking(change: number) {
  working = Math.max(0, working + change);
  if (change > 0) onWorking?.();
}

/** Told when such work holds more, to check the budget (`cache.ts`). */
export function whenWorking(listener: () => void) {
  onWorking = listener;
}
