import type { Runner } from '../src/check/runner';

/** A run timed: its wall time, its longest path (ms), the load then, and whether it left a core for every worker and the caller. */
export type Timed<T> = {
  result: T;
  wall: number;
  path: number;
  load: number;
  spare: boolean;
};

export function startPool(
  size: number,
  options?: { shared?: boolean },
): Promise<{
  runner: Runner;
  time<T>(run: () => Promise<T> | T): Promise<Timed<T>>;
  spareBytes(): Promise<number[]>;
  stopWorker(slot: number): Promise<void>;
  close(): Promise<void>;
}>;
