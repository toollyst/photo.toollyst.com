/*
 * Worker only: the render worker, and the model worker, which is told
 * (`handMovedToModels`). Whether a hand moves a value on the screen now: a
 * model holds the GPU for seconds at a time, and what follows the hand
 * would come in jumps beside it. Work that can wait goes on once the hand
 * is still.
 */

/** Still this long, in ms, a hand has let go, or looks at what it did: longer than a slow picture takes, whose next value waits for it. */
const STILL = 1000;
/** As long, in ms, while what a move made is drawn: the window sends the next value once it is, or after this long without. */
const DRAWN = 1500;

/** When the hand is still, unless it moves again. */
let until = Number.NEGATIVE_INFINITY;
/** How long a hand has moved in all, up to `until`, in ms. */
let moving = 0;

/** A run for a value being moved came, or its picture is `drawn` (`run.ts`): a hand is still for long enough only from then on. */
export function handMoved(drawn = false) {
  const now = performance.now();
  const next = now + STILL + (drawn ? 0 : DRAWN);
  moving += next - Math.max(now, until);
  until = next;
}

/** Whether a hand moves a value, or did a moment ago. */
export const handMoves = () => performance.now() < until;

/** Resolves once no value has moved for a while: at once when none does. */
export async function handStill() {
  for (;;) {
    const left = until - performance.now();
    if (left <= 0) return;
    await new Promise((done) => setTimeout(done, left));
  }
}

/** How long hands have moved in all until now, in ms: what waited for them counts it out of the time it took. */
export const handTime = () => moving - Math.max(0, until - performance.now());
