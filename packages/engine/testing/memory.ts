import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

/*
 * What a writer keeps in memory while it works, for a test that it does
 * not grow with the picture: the bytes of every live ArrayBuffer after a
 * full collection, but those a Blob holds (the browser keeps them outside
 * the page's memory, and on the disk when there are many), and the
 * largest typed array made. Node only.
 */

setFlagsFromString('--expose_gc');
const collect = runInNewContext('gc') as () => void;
const { process } = globalThis as unknown as { process: MeteredProcess };

const ARRAYS = [
  'ArrayBuffer',
  'Uint8Array',
  'Uint8ClampedArray',
  'Uint16Array',
  'Uint32Array',
  'Float32Array',
  'Float64Array',
] as const;

export type Meter = {
  /** Measures now; what it reads on is let go first. */
  look(): Promise<void>;
  /** The most bytes live at a look, past what there was at the start. */
  peak(): number;
  /** The bytes of the largest array made. */
  largest(): number;
  /** Puts the globals back. */
  stop(): void;
};

/** Watches from here on, until `stop`. */
export async function memoryMeter(): Promise<Meter> {
  const globals = globalThis as unknown as Record<string, unknown>;
  const before = new Map<string, unknown>();
  let largest = 0;
  for (const name of ARRAYS) {
    const Real = globals[name] as new (...args: unknown[]) => ArrayBufferView;
    before.set(name, Real);
    globals[name] = new Proxy(Real, {
      construct(target, args, newTarget) {
        const made = Reflect.construct(
          target,
          args,
          newTarget === globals[name] ? target : newTarget,
        );
        // A view of a buffer there already takes nothing.
        if (
          !(
            args[0] instanceof (before.get('ArrayBuffer') as typeof ArrayBuffer)
          )
        ) {
          largest = Math.max(largest, made.byteLength);
        }
        return made;
      },
    });
  }
  const RealBlob = Blob;
  before.set('Blob', RealBlob);
  let inBlobs = 0;
  globals.Blob = class extends RealBlob {
    constructor(parts: BlobPart[] = [], options?: BlobPropertyBag) {
      super(parts, options);
      for (const part of parts) {
        if (!(part instanceof RealBlob)) {
          inBlobs += (part as ArrayBufferView).byteLength;
        }
      }
    }
  };
  const live = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    // The second ends the sweep the first began on another thread.
    collect();
    collect();
    return process.memoryUsage().arrayBuffers - inBlobs;
  };
  const start = await live();
  let peak = 0;
  return {
    async look() {
      let now = (await live()) - start;
      // What an answered question held goes a turn or two after it: a new
      // most is one only when it is still there then.
      for (let more = 0; more < 3 && now > peak; more++) {
        now = Math.min(now, (await live()) - start);
      }
      peak = Math.max(peak, now);
    },
    peak: () => peak,
    largest: () => largest,
    stop() {
      for (const [name, real] of before) globals[name] = real;
    },
  };
}
