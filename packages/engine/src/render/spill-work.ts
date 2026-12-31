import { OutOfDisk, SpillPool } from '../core/pixels/spill-plane';
import { outOfDiskText, type Spill } from '../stack/budget';
import { holdWorking } from './memory-budget';
import { scratchNow } from './scratch';

/*
 * Worker only. Work past the engine's memory budget (Panorama and Merge
 * photos, `stack/spilled.ts`; RT-154) in a pool of its own: the share of
 * the budget it may keep (`stack/budget.ts`'s `spillFor`), the worker's
 * scratch past it, and what it holds counted in the budget meanwhile so
 * the cache makes room (`memory-budget.ts`'s `holdWorking`). Work within
 * the budget that holds a good part of it counts so too (`holding`).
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

/**
 * `work` that holds up to `bytes` in memory while it runs, counted in the
 * budget from before it starts till it is done or fails: the cache makes
 * room in a task of its own (`cache.ts`'s sweep), which goes first.
 */
export async function holding<T>(
  bytes: number,
  work: () => Promise<T>,
): Promise<T> {
  holdWorking(bytes);
  try {
    await new Promise((done) => setTimeout(done, 0));
    return await work();
  } finally {
    holdWorking(-bytes);
  }
}

/** What is held that the cache is given a turn to make room for first. */
const LARGE = 32 * 1024 * 1024;

/** `holding`, but with no turn for the cache where `bytes` are few: a stroke's work is not worth waiting. */
export async function holdingForStroke<T>(
  bytes: number,
  work: () => T | Promise<T>,
): Promise<T> {
  if (bytes >= LARGE) return holding(bytes, async () => work());
  holdWorking(bytes);
  try {
    return await work();
  } finally {
    holdWorking(-bytes);
  }
}
