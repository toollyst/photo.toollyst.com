import { OutOfDisk, SpillPool } from '../core/pixels/spill-plane';
import { outOfDiskText, type Spill } from '../stack/budget';
import { holdWorking } from './memory-budget';
import { scratchNow } from './scratch';

/*
 * Worker only. Work past the engine's memory budget (Panorama and Merge
 * photos, `stack/spilled.ts`; RT-154) in a pool of its own: the share of
 * the budget it may keep (`stack/budget.ts`'s `spillFor`), the worker's
 * scratch past it, and what it holds counted in the budget meanwhile so
 * the cache makes room (`memory-budget.ts`'s `holdWorking`).
 */

/** The bytes the worker's scratch may still take; null without one. */
export const scratchFree = () => scratchNow()?.free() ?? null;

/**
 * `work` in a pool as `spill` says, let go when it is done; a disk that
 * filled up meanwhile said in words (`what` at `size`).
 */
export async function spilling<T>(
  what: string,
  size: { width: number; height: number },
  spill: Spill,
  work: (pool: SpillPool) => Promise<T>,
): Promise<T> {
  const pool = new SpillPool(spill.limit, scratchNow(), holdWorking);
  try {
    return await work(pool);
  } catch (error) {
    if (error instanceof OutOfDisk) throw new Error(outOfDiskText(what, size));
    throw error;
  } finally {
    pool.close();
  }
}
