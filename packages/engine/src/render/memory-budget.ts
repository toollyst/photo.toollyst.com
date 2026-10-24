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
