import { handMoves, handStill } from '../render/screen/hand';

/*
 * Model worker only. A run of a large model is seconds of work for the GPU,
 * and what follows a hand on the screen comes in jumps beside it. The
 * runtime hands the work over in small pieces, some hundreds a run, so a
 * run that may wait (`patient`) rests between two of them: while a hand
 * moves a value none goes to the GPU, and it goes on once that is still.
 *
 * The runtime calls the GPU itself, so the browser's own classes ask here
 * first, in this worker alone. What the GPU takes in order (work, what is
 * written for it, a buffer read back or let go) waits in that order behind
 * work that rests, and is otherwise as the runtime made it: the model draws
 * the same to the bit. Error scopes need no place in it: the runtime closes
 * its own once it has read back what it drew.
 */

type Next = { go: () => void; work: boolean };

const waiting: Next[] = [];
/** Whether the run going on may wait. */
let patient = false;
let resting = false;

/** Hands over what waits, up to work that is to rest. */
function move() {
  for (let next = waiting[0]; next; next = waiting[0]) {
    if (next.work && handMoves()) {
      rest();
      return;
    }
    waiting.shift();
    next.go();
  }
}

function rest() {
  if (resting) return;
  resting = true;
  void handStill().then(() => {
    resting = false;
    move();
  });
}

function wait(go: () => void, work = false) {
  waiting.push({ go, work });
  rest();
}

let asked = false;

/** The browser's classes ask here from now on. */
function askHere() {
  if (asked || typeof GPUQueue === 'undefined') return;
  asked = true;
  const { submit, writeBuffer } = GPUQueue.prototype;
  const { mapAsync, destroy } = GPUBuffer.prototype;
  GPUQueue.prototype.submit = function (commands) {
    if (!waiting.length && !(patient && handMoves())) {
      return submit.call(this, commands);
    }
    wait(() => submit.call(this, commands), true);
  };
  GPUQueue.prototype.writeBuffer = function (buffer, at, data, from, size) {
    if (!waiting.length) {
      return writeBuffer.call(this, buffer, at, data, from, size);
    }
    // As it is now: the runtime writes over its memory.
    const now = (data as Uint8Array<ArrayBuffer>).slice(0);
    wait(() => writeBuffer.call(this, buffer, at, now, from, size));
  };
  GPUBuffer.prototype.mapAsync = function (...args) {
    if (!waiting.length) return mapAsync.apply(this, args);
    return new Promise((resolve, reject) => {
      wait(() => void mapAsync.apply(this, args).then(resolve, reject));
    });
  };
  GPUBuffer.prototype.destroy = function () {
    if (!waiting.length) return destroy.call(this);
    wait(() => destroy.call(this));
  };
}

/** A run whose work on the GPU may wait for the screen's. One at a time (`turns.ts`). */
export async function inLine<T>(run: () => Promise<T>): Promise<T> {
  askHere();
  patient = true;
  try {
    return await run();
  } finally {
    patient = false;
  }
}
