/*
 * The render worker's one memory budget (high-bit-pipeline.md §3, the user
 * 2026-10-24: "Photoshop's way, 70 % of RAM and the disk"): a share of the
 * machine's memory that the cached pixels, the GPU's kept pictures and its
 * kept tables all count in. Past it, the least recently used pixels go to
 * the disk's scratch (`cache.ts`). The share is a setting (70 % unless
 * the person changes it). What other workers hold counts in it too: the
 * model worker's loaded models (`holdElsewhere`).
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

/** Told when such work, or another worker, holds more, to check the budget (`cache.ts`). */
export function whenWorking(listener: () => void) {
  onWorking = listener;
}

/**
 * What other workers hold, by who (the model worker's loaded models, RT-186):
 * it counts in the budget too, and when the budget is short, what they hold
 * idle goes before any pixels (`cache.ts`'s trim), asked of them by
 * `makeRoom`. They say what they hold over their port.
 */
type Elsewhere = {
  bytes: number;
  /** What letting go of what they hold idle would give back. */
  idle: number;
  makeRoom: (bytes: number) => void;
};
const elsewhere = new Map<string, Elsewhere>();

/** What `who` holds now, and how to ask it for room; holding more checks the budget. */
export function holdElsewhere(
  who: string,
  held: { bytes: number; idle: number },
  makeRoom: (bytes: number) => void,
) {
  const before = elsewhere.get(who)?.bytes ?? 0;
  elsewhere.set(who, { bytes: held.bytes, idle: held.idle, makeRoom });
  if (held.bytes > before) onWorking?.();
}

/** `who` stopped: what it held is gone. */
export function forgetElsewhere(who: string) {
  elsewhere.delete(who);
}

/** Bytes other workers hold. */
export function heldElsewhere(): number {
  let total = 0;
  for (const { bytes } of elsewhere.values()) total += bytes;
  return total;
}

/**
 * Asks other workers to let go of up to `bytes` of what they hold idle,
 * and gives what they will, counted as gone now (what they say next puts
 * it right).
 */
export function letGoElsewhere(bytes: number): number {
  let counted = 0;
  for (const holder of [...elsewhere.values()]) {
    const ask = Math.min(holder.idle, bytes - counted);
    if (ask <= 0) continue;
    holder.idle -= ask;
    holder.bytes -= ask;
    counted += ask;
    holder.makeRoom(ask);
  }
  return counted;
}
