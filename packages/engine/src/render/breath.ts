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
