// Work cut into pieces for the measures. A pass over a picture is a batch
// of jobs, each a range of 32-row strips (or of blocks, or of windows); a
// measure is a plan, a generator that yields its batches and is given
// their results back, so the same code runs on this thread (`runPlan`) or
// on a runner's workers (`runPlanOn`). It gives the same numbers to the
// bit however it is cut: a piece never cuts through what is summed (a
// strip holds whole blocks and grid cells), and the pieces' sums are
// added in the strips' order. A batch names its task, so a worker that
// loads the same tasks (`tasks.ts`) can run it; on this thread its
// function is called. A task says the parts of its job's arrays it reads
// and writes (`Part`): on shared memory the workers read and write the
// plan's arrays themselves; otherwise a job is sent with only the parts
// it reads (`sendable`), each worker writes its own copy, and the parts
// it wrote are sent back and put in the plan's (`runJob`, `putBack`).
// Shared memory is only quicker, never needed. Pure.

/** A part of an array a job reads or writes: `count` runs of `length` values, `step` apart, from `start` (rows: one run; columns: a run a row). */
export type Part = {
  array: Typed;
  start: number;
  length: number;
  step: number;
  count: number;
};

/** Rows `from`–`to` of `array` (`width` values a row), as many of them as it has. */
export const rowsPart = (
  array: Typed,
  width: number,
  from: number,
  to: number,
): Part => {
  const rows = Math.floor(array.length / width);
  const first = Math.max(0, Math.min(rows, from));
  const last = Math.max(first, Math.min(rows, to));
  return {
    array,
    start: first * width,
    length: (last - first) * width,
    step: 0,
    count: 1,
  };
};

/** Columns `from`–`to` of `array`, `width` × `height`. */
export const columnsPart = (
  array: Typed,
  width: number,
  height: number,
  from: number,
  to: number,
): Part => ({
  array,
  start: from,
  length: to - from,
  step: width,
  count: height,
});

/** All of `array`. */
export const allOf = (array: Typed): Part =>
  rowsPart(array, array.length, 0, 1);

/** A pass: its name (what a worker knows it by), what it does with a job, and the parts of the job's arrays that reads and writes. */
export type Task<J> = {
  name: string;
  run: (job: J) => unknown;
  reads: (job: J) => Part[];
  writes: (job: J) => Part[];
};

/** A task named `name` (see `Task`): what it reads and writes always said, `returnsOnly` for one that writes nothing. */
export const task = <J>(
  name: string,
  run: (job: J) => unknown,
  parts: { reads: (job: J) => Part[]; writes: (job: J) => Part[] },
): Task<J> => ({ name, run, ...parts });

/** The `writes` of a task that only returns what it makes. */
export const returnsOnly = (): Part[] => [];

/** A pass: its task and its jobs. */
export type Batch = { task: Task<never>; jobs: unknown[] };

/** A job done where it was sent: what it returned, and the parts it wrote of arrays not on shared memory, packed (null for those on it). */
export type Done = { result: unknown; parts: (Typed | null)[] };

/** A measure's work: yields its batches, is given each one's results (in the jobs' order), returns what it measured. */
export type Plan<T> = Generator<Batch, T, unknown[]>;

/** How a plan's passes are cut, and whether their arrays live on shared memory (a worker writes its rows in place). */
export type Cut = { bands: number; shared: boolean };

/** One thread, in one piece: what a measure does when it is not given a runner. */
export const WHOLE: Cut = { bands: 1, shared: false };

/**
 * What runs a plan's batches elsewhere (workers, each loading `tasks.ts`
 * and doing each job with `runJob`), in pieces of `bands`: each job (as
 * `sendable` makes it, its parts' buffers `handedOver`) done, in the
 * jobs' order. `rest` when a plan is done: its workers let their spare
 * arrays go (`letSpareGo`), after the jobs they were given.
 */
export type Runner = Cut & {
  map(task: string, jobs: unknown[]): Promise<Done[]>;
  rest?(): void;
};

/**
 * How many workers to share a measure's batches out to on a machine of
 * `cores` with `load` threads already waiting for one (a load average;
 * 0 where it cannot be known, as in a browser): one core left for the
 * window, half the load given way to, at least 2 and at most 6. A 24 MP
 * picture's tells: on 10 cores under a load of 4–7, 6 workers beat 4;
 * under 14–20, 4 beat 6 and were still well ahead of one thread. Cores
 * not known (`navigator.hardwareConcurrency` missing) give the least, a
 * load not known none.
 */
export const poolSize = (cores: number | undefined, load = 0) => {
  const known = (n: number | undefined) =>
    n !== undefined && Number.isFinite(n) ? n : 0;
  return Math.max(
    2,
    Math.min(6, known(cores) - 1 - Math.floor(known(load) / 2)),
  );
};

/** A batch of `jobs` for `task`. */
export const batch = <J>(task: Task<J>, jobs: J[]): Batch => ({
  task: task as Task<never>,
  jobs,
});

/** Runs `plan` on this thread. */
export function runPlan<T>(plan: Plan<T>): T {
  let step = plan.next();
  while (!step.done) {
    const { task, jobs } = step.value;
    step = plan.next(jobs.map((job) => task.run(job as never)));
  }
  return step.value;
}

const isShared = (array: Typed) => array.buffer instanceof SharedArrayBuffer;

/** `part` of its array, its runs one after another. */
function packed({ array, start, length, step, count }: Part): Typed {
  const out = new (array.constructor as TypedOf<Typed>)(length * count);
  for (let i = 0; i < count; i++) {
    const at = start + i * step;
    out.set(array.subarray(at, at + length) as never, i * length);
  }
  return out;
}

/** `values` (`packed`) put back where `part` is, in `array`. */
function place(
  array: Typed,
  { start, length, step, count }: Omit<Part, 'array'>,
  values: Typed,
) {
  for (let i = 0; i < count; i++) {
    array.set(
      values.subarray(i * length, (i + 1) * length) as never,
      start + i * step,
    );
  }
}

/** An array sent as only some parts of it (`sendable`): its kind, its length, and the parts. */
type Sparse = {
  sparse: string;
  length: number;
  parts: (Omit<Part, 'array'> & { values: Typed })[];
};

const isSparse = (value: unknown): value is Sparse =>
  !!value &&
  typeof value === 'object' &&
  typeof (value as Sparse).sparse === 'string';

const KINDS: Record<string, TypedOf<Typed>> = {
  Uint8ClampedArray,
  Float32Array,
  Float64Array,
  Uint8Array,
  Uint16Array,
  Uint32Array,
  Int32Array,
};

/** `value` with each array in it `swap`ped (an array in two places swapped once), its objects and lists copied. */
function swapped(
  value: unknown,
  swap: (array: Typed) => unknown,
  done = new Map<unknown, unknown>(),
): unknown {
  if (done.has(value)) return done.get(value);
  let out: unknown;
  if (ArrayBuffer.isView(value)) out = swap(value as Typed);
  else if (isSparse(value)) out = swap(value as never);
  else if (Array.isArray(value)) {
    out = value.map((each) => swapped(each, swap, done));
  } else if (value && typeof value === 'object') {
    out = Object.fromEntries(
      Object.entries(value).map(([key, each]) => [
        key,
        swapped(each, swap, done),
      ]),
    );
  } else return value;
  done.set(value, out);
  return out;
}

/**
 * `job` of `task` as it is sent to a worker: each array not on shared
 * memory that the task reads, only the parts it reads; one it only
 * writes, none of it (the worker's own, to write); one it says nothing of,
 * whole. Arrays on shared memory as they are.
 */
export function sendable(task: Task<never>, job: unknown): unknown {
  const reads = new Map<Typed, Part[]>();
  for (const part of task.reads(job as never)) {
    if (isShared(part.array)) continue;
    reads.set(part.array, [...(reads.get(part.array) ?? []), part]);
  }
  const written = new Set(task.writes(job as never).map(({ array }) => array));
  return swapped(job, (array) => {
    if (isShared(array) || !(reads.has(array) || written.has(array))) {
      return array;
    }
    return {
      sparse: array.constructor.name,
      length: array.length,
      parts: (reads.get(array) ?? []).map((part) => {
        const { array: _, ...where } = part;
        return { ...where, values: packed(part) };
      }),
    } satisfies Sparse;
  });
}

/** The buffers of a `sendable` job's parts: its own, to be handed over (transferred). */
export function handedOver(sent: unknown): ArrayBufferLike[] {
  const buffers: ArrayBufferLike[] = [];
  swapped(sent, (value) => {
    if (isSparse(value)) {
      for (const { values } of value.parts) buffers.push(values.buffer);
    }
    return value;
  });
  return buffers;
}

/**
 * The arrays a worker made whole for its last jobs, by kind and length,
 * to make the next whole in: a job's arrays are as long as the picture's,
 * and new ones each job keep the collector busy. Only arrays sent in
 * parts (not on shared memory); kept while a plan runs.
 */
const spare = new Map<string, Typed[]>();

/** Lets the spare arrays go: what a worker does when a plan is done (`Runner.rest`; a 24 MP picture's are about half a gigabyte). */
export const letSpareGo = () => spare.clear();

/** How many bytes the spare arrays hold. */
export const spareBytes = () =>
  [...spare.values()].flat().reduce((sum, array) => sum + array.byteLength, 0);

/**
 * A `sendable` job made whole again where it was sent: each array sent in
 * parts its full length (a spare one), what `task` writes of it zero and
 * then its parts in place; the rest of it is not read. An array sent
 * whole is used as it came (its buffer is this side's own). The arrays
 * taken.
 */
function whole(task: Task<never>, sent: unknown) {
  const taken: [string, Typed][] = [];
  const made: [Typed, Sparse][] = [];
  const job = swapped(sent, (value) => {
    if (!isSparse(value)) return value;
    const key = `${value.sparse}:${value.length}`;
    const [first, ...more] = value.parts;
    const array =
      first && !more.length && isWhole(first, value.length)
        ? first.values
        : (spare.get(key)?.pop() ?? new KINDS[value.sparse](value.length));
    taken.push([key, array]);
    if (array !== first?.values) made.push([array, value]);
    return array;
  });
  const filled = new Set(made.map(([array]) => array));
  for (const { array, ...where } of task.writes(job as never)) {
    if (!filled.has(array)) continue;
    for (let i = 0; i < where.count; i++) {
      const at = where.start + i * where.step;
      array.fill(0, at, at + where.length);
    }
  }
  for (const [array, { parts }] of made) {
    for (const { values, ...where } of parts) place(array, where, values);
  }
  return { job, taken };
}

/** Whether a part is all of an array `length` long. */
const isWhole = (
  { start, length, count }: Omit<Part, 'array'>,
  whole: number,
) => start === 0 && count === 1 && length === whole;

/** Does a `sendable` job of `task` where it was sent (a worker): see `Done`. The parts' buffers are its own, to be handed over. */
export function runJob(task: Task<never>, sent: unknown): Done {
  const { job, taken } = whole(task, sent);
  const result = task.run(job as never);
  const parts = task
    .writes(job as never)
    .map((part) => (isShared(part.array) ? null : packed(part)));
  for (const [key, array] of taken) {
    spare.set(key, [...(spare.get(key) ?? []), array]);
  }
  return { result, parts };
}

/** What `job` of `task` returned, the parts it wrote (`runJob`) put in its arrays here. */
export function putBack(task: Task<never>, job: unknown, done: Done): unknown {
  task.writes(job as never).forEach(({ array, ...where }, w) => {
    const values = done.parts[w];
    if (values) place(array, where, values);
  });
  return done.result;
}

/** Runs `plan` with `runner`'s workers; then they rest, done or failed. */
export async function runPlanOn<T>(plan: Plan<T>, runner: Runner): Promise<T> {
  try {
    let step = plan.next();
    while (!step.done) {
      const { task, jobs } = step.value;
      const done = await runner.map(
        task.name,
        jobs.map((job) => sendable(task, job)),
      );
      step = plan.next(done.map((each, i) => putBack(task, jobs[i], each)));
    }
    return step.value;
  } finally {
    runner.rest?.();
  }
}

/** The rows a strip holds: a block of the largest measure (32 px), four JPEG cells. */
export const STRIP = 32;

/**
 * `0`–`length` cut into at most `bands` ranges, each of whole pieces of
 * `piece` (the last may be short), in order. Bands that are not a whole
 * number of one or more (NaN, 0) are one.
 */
export function rangesOf(
  length: number,
  bands: number,
  piece = 1,
): [number, number][] {
  const pieces = Math.ceil(length / piece);
  const many = Math.max(1, Math.min(Math.floor(bands) || 1, pieces));
  const out: [number, number][] = [];
  for (let i = 0; i < many; i++) {
    const from = Math.floor((i * pieces) / many) * piece;
    const to = Math.min(length, Math.floor(((i + 1) * pieces) / many) * piece);
    if (to > from) out.push([from, to]);
  }
  return out.length ? out : [[0, 0]];
}

export type Typed =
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
