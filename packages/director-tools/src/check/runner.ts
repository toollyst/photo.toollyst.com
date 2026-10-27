// Work cut into pieces for the measures. A pass over a picture is a batch
// of jobs, each a range of 32-row strips (or of blocks, or of windows); a
// measure is a plan, a generator that yields its batches and is given
// their results back, so the same code runs on this thread (`runPlan`) or
// on a runner's workers (`runPlanOn`). It gives the same numbers to the
// bit however it is cut: a piece never cuts through what is summed (a
// strip holds whole blocks and grid cells), and the pieces' sums are
// added in the strips' order. A batch names its task, so a worker that
// loads the same tasks (`tasks.ts`) can run it; on this thread its
// function is called. Pure.

/** A pass: the task's name and function, and its jobs. */
export type Batch = {
  task: string;
  run: (job: never) => unknown;
  jobs: unknown[];
};

/** A measure's work: yields its batches, is given each one's results (in the jobs' order), returns what it measured. */
export type Plan<T> = Generator<Batch, T, unknown[]>;

/** How a plan's passes are cut, and whether their arrays live on shared memory (a worker writes its rows in place). */
export type Cut = { bands: number; shared: boolean };

/** One thread, in one piece: what a measure does when it is not given a runner. */
export const WHOLE: Cut = { bands: 1, shared: false };

/** What runs a plan's batches elsewhere (workers, each loading `tasks.ts`), in pieces of `bands`. */
export type Runner = Cut & {
  map(task: string, jobs: unknown[]): Promise<unknown[]>;
};

/**
 * How many workers to share a measure's batches out to on a machine of
 * `cores` with `load` threads already waiting for one (a load average;
 * 0 where it cannot be known, as in a browser): one core left for the
 * window, half the load given way to, at least 2 and at most 6. A 24 MP
 * picture's tells: on 10 cores under a load of 4–7, 6 workers beat 4;
 * under 14–20, 4 beat 6 and were still well ahead of one thread.
 */
export const poolSize = (cores: number, load = 0) =>
  Math.max(2, Math.min(6, cores - 1 - Math.floor(load / 2)));

/** A batch of `jobs` for `run`, by the name a worker knows it by. */
export const batch = <J>(task: string, run: (job: J) => unknown, jobs: J[]) =>
  ({ task, run: run as (job: never) => unknown, jobs }) satisfies Batch;

/** Runs `plan` on this thread. */
export function runPlan<T>(plan: Plan<T>): T {
  let step = plan.next();
  while (!step.done) {
    const { run, jobs } = step.value;
    step = plan.next(
      jobs.map((job) => (run as (job: unknown) => unknown)(job)),
    );
  }
  return step.value;
}

/** Runs `plan` with `runner`'s workers. */
export async function runPlanOn<T>(plan: Plan<T>, runner: Runner): Promise<T> {
  let step = plan.next();
  while (!step.done) {
    const { task, jobs } = step.value;
    step = plan.next(await runner.map(task, jobs));
  }
  return step.value;
}

/** The rows a strip holds: a block of the largest measure (32 px), four JPEG cells. */
export const STRIP = 32;

/**
 * `0`–`length` cut into at most `bands` ranges, each of whole pieces of
 * `piece` (the last may be short), in order.
 */
export function rangesOf(
  length: number,
  bands: number,
  piece = 1,
): [number, number][] {
  const pieces = Math.ceil(length / piece);
  const many = Math.max(1, Math.min(bands, pieces));
  const out: [number, number][] = [];
  for (let i = 0; i < many; i++) {
    const from = Math.floor((i * pieces) / many) * piece;
    const to = Math.min(length, Math.floor(((i + 1) * pieces) / many) * piece);
    if (to > from) out.push([from, to]);
  }
  return out.length ? out : [[0, 0]];
}

type Typed =
  | Uint8ClampedArray
  | Float32Array
  | Float64Array
  | Uint8Array
  | Uint16Array
  | Uint32Array
  | Int32Array;
type TypedOf<T extends Typed> = {
  new (buffer: ArrayBufferLike): T;
  new (length: number): T;
  BYTES_PER_ELEMENT: number;
};

/** An array of `length`, on shared memory when the work is cut for workers. */
export function make<T extends Typed>(
  kind: TypedOf<T>,
  length: number,
  cut: Cut,
): T {
  return cut.shared
    ? new kind(new SharedArrayBuffer(length * kind.BYTES_PER_ELEMENT))
    : new kind(length);
}

/** `values` on shared memory when the work is, a copy if it is not there yet. */
export function shareable<T extends Typed>(values: T, cut: Cut): T {
  if (!cut.shared || values.buffer instanceof SharedArrayBuffer) return values;
  const copy = make(
    values.constructor as unknown as TypedOf<T>,
    values.length,
    cut,
  );
  copy.set(values as never);
  return copy;
}
