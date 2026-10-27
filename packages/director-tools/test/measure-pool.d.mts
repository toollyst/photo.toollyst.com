import type { Runner } from '../src/check/runner';

/** A run timed: its wall time, its longest path (ms), and the load then. */
export type Timed<T> = { result: T; wall: number; path: number; load: number };

export function startPool(
  size: number,
  options?: { shared?: boolean },
): Promise<{
  runner: Runner;
  time<T>(run: () => Promise<T> | T): Promise<Timed<T>>;
  close(): Promise<void>;
}>;
