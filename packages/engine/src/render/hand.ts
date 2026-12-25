/*
 * Worker only. Whether a hand moves a value on the screen now: a model
 * holds the GPU for seconds at a time, and what follows the hand would come
 * in jumps beside it. Work that can wait begins once the hand is still.
 */

/** Still this long, in ms, a hand has let go, or looks at what it did: longer than a slow picture takes, whose next value waits for it. */
const STILL = 1000;

let moved = Number.NEGATIVE_INFINITY;

/** A run for a value being moved came (`run.ts`). */
export function handMoved() {
  moved = performance.now();
}

/** Resolves once no value has moved for a while: at once when none does. */
export async function handStill() {
  for (;;) {
    const left = moved + STILL - performance.now();
    if (left <= 0) return;
    await new Promise((done) => setTimeout(done, left));
  }
}
