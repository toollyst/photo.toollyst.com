import { holdElsewhere } from './memory-budget';

/** Kept this long past its last use. */
export const KEPT_MS = 10_000;

/**
 * Worker only. A place for what a layer worked out of the picture it drew
 * last: a slider dragged changes only part of the work, and the rest is
 * found here. One thing at a time, let go a while after its last use or as
 * soon as memory is short; `who` names it in the memory budget.
 */
export function keptBriefly<T>(
  who: string,
  bytesOf: (kept: T) => number,
  ms = KEPT_MS,
) {
  let kept: T | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const keep = (next: T | null) => {
    kept = next;
    clearTimeout(timer);
    if (next) timer = setTimeout(() => keep(null), ms);
    const bytes = next ? bytesOf(next) : 0;
    holdElsewhere(who, { bytes, idle: bytes }, () => keep(null));
  };
  return { last: () => kept, keep };
}
