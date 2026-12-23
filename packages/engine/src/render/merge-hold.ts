/*
 * Worker only. For tests: a merge working out full size waits before its
 * first piece while a test holds it (`holdMerge`), so what goes on beside
 * it (an edit above it, another photo's, an export) is seen in that order
 * at any load, not raced against the clock. Nothing holds unless a test
 * asks. And how many merges were past the memory budget, made a band at a
 * time: what a test of that must see happen.
 */

let hold: {
  started: () => void;
  released: Promise<void>;
  release: () => void;
} | null = null;

/** Holds the next merge at full size before its first piece; resolves once one waits there. */
export function holdMerge(): Promise<void> {
  return new Promise((started) => {
    let release = () => {};
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    hold = { started, released, release };
  });
}

/** Lets a held merge go on. */
export function releaseMerge() {
  hold?.release();
  hold = null;
}

/** Where a merge at full size waits while a test holds it. */
export async function mergeHeld(scale: number) {
  if (!hold || scale !== 1) return;
  hold.started();
  await hold.released;
}

let banded = 0;

/** A merge past the memory budget was made, a band at a time. */
export function tellBanded() {
  banded++;
}

/** How many merges this worker made a band at a time. */
export const bandedMerges = () => banded;
