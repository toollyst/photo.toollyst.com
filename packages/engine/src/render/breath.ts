import type { Steps } from '../selection/edging/plane';

/*
 * Worker only. Room between the pieces of a long, plain computation (a
 * 24 MP photo sharpened takes seconds): messages that came meanwhile (the
 * view moved, a newer value) are answered before it goes on.
 */

const channel =
  typeof MessageChannel === 'undefined' ? null : new MessageChannel();
const waiting: (() => void)[] = [];
if (channel) channel.port1.onmessage = () => waiting.shift()?.();

/** Lets the worker answer what has come, then goes on: a task of its own, without a timer's wait. */
export const breath = (): Promise<void> =>
  new Promise((resolve) => {
    if (!channel) {
      setTimeout(resolve, 0);
      return;
    }
    waiting.push(resolve);
    channel.port2.postMessage(null);
  });

/** Why work nobody waits for any more is left. */
export const NOT_WANTED = 'Something else is wanted by now.';

/** A long piece of work, and room after it for what waits: at least this often, in ms. */
const PIECE_MS = 12;

/** For work that goes from piece to piece by itself, called between two: a breath whenever they took a while. */
export function breather(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < PIECE_MS) return;
    await breath();
    since = performance.now();
  };
}

/** Takes the steps, with a breath whenever they took a while (`piece`, ms); `live` says whether they are still wanted. */
export async function taken<Result>(
  steps: Steps<Result>,
  live: () => boolean = () => true,
  piece = PIECE_MS,
): Promise<Result> {
  let since = performance.now();
  for (;;) {
    const { done, value } = steps.next();
    if (done) return value;
    if (performance.now() - since < piece) continue;
    await breath();
    if (!live()) throw new Error(NOT_WANTED);
    since = performance.now();
  }
}
