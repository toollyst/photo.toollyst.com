import { letGoOfBytes } from '../core/let-go';
import type { MergePortRequest, MergeWork } from '../merge-worker/protocol';
import { buffersOf } from '../merge-worker/work';
import {
  CoarseFusion,
  type Fusion,
  type FusionShot,
  type FusionStrip,
  stripsOf,
} from '../stack/fusion';
import { GivenPorts } from './given-ports';
import type { WorkerMessage } from './protocol';

/*
 * Worker only. A merge's heavy pieces are worked out by the merge workers,
 * over ports the main thread gives on first use: this worker only reads
 * the shots and draws what comes back, so other photos go on meanwhile.
 * What is asked hands its pixels over; they are gone here.
 */

let post: ((message: WorkerMessage) => void) | null = null;
const workers = new GivenPorts<MergePortRequest>(
  () => {
    post?.({ type: 'merge-ports' });
    return Boolean(post);
  },
  'Merging the photos stopped. Try again.',
  'Photos can’t be merged here.',
);

/** Set by the worker: how messages reach the main thread. */
export function connectMerging(send: (message: WorkerMessage) => void) {
  post = send;
}

/** The main thread's answer to `merge-ports`: a port to each merge worker. */
export const mergePorts = (ports: MessagePort[]) => workers.given(ports);

/** A merge worker stopped: what was asked of them fails, the next use starts them again. */
export const mergingLost = () => workers.lost();

/** Questions each worker has not answered yet. */
const busy = new WeakMap<MessagePort, number>();

async function askOf<Value>(
  port: MessagePort,
  work: MergeWork,
): Promise<Value> {
  busy.set(port, (busy.get(port) ?? 0) + 1);
  try {
    return await workers.ask<Value>(
      port,
      (id) => ({ ...work, id }),
      buffersOf(work),
    );
  } finally {
    busy.set(port, (busy.get(port) ?? 1) - 1);
  }
}

/** Has a piece worked out by the merge worker with the least to do. */
export async function away<Value>(work: MergeWork): Promise<Value> {
  const ports = await workers.get();
  const least = ports.reduce((a, b) =>
    (busy.get(b) ?? 0) < (busy.get(a) ?? 0) ? b : a,
  );
  return askOf(least, work);
}

/** Answers kept for the same question asked again: as many as a person goes back and forth between. */
const KEPT = 4;
const kept = new Map<string, Promise<unknown>>();

/** What floats are, near enough never the same for others (FNV-1a over their bits). */
function hashOf(floats: Float32Array, hash: number): number {
  const bits = new Uint32Array(floats.buffer, floats.byteOffset, floats.length);
  let out = hash;
  for (let i = 0; i < bits.length; i++)
    out = Math.imul(out ^ bits[i], 16777619);
  return out;
}

/**
 * `away`, answered at once when it was asked before of the same small
 * copies: another value of a merge is drawn on what is known of its shots.
 */
export function awayOnce<Value>(
  copies: readonly Float32Array[],
  about: string,
  work: MergeWork,
): Promise<Value> {
  const key = `${about}:${copies.map((copy) => `${copy.length},${hashOf(copy, 2166136261)}`).join()}`;
  const before = kept.get(key);
  if (before) {
    kept.delete(key);
    kept.set(key, before);
    return before as Promise<Value>;
  }
  const asked = away<Value>(work);
  kept.set(key, asked);
  asked.catch(() => kept.delete(key));
  if (kept.size > KEPT) kept.delete(kept.keys().next().value as string);
  return asked;
}

let jobs = 0;

/**
 * Pieces of one merge asked for as they are read, each worker given two at
 * a time: `ask` waits while all have enough. `first` goes with the first a
 * worker is given. `end` waits for the rest and lets go of the merge.
 */
export async function sharedOut<Value>(first: Partial<MergeWork> = {}) {
  const ports = await workers.get();
  const job = ++jobs;
  const told = new Set<MessagePort>();
  const going = new Set<Promise<void>>();
  let failed: unknown = null;
  const free = () => ports.find((port) => (busy.get(port) ?? 0) < 2);
  return {
    job,
    async ask(work: MergeWork, use: (value: Value) => void) {
      let port = free();
      while (!port) {
        // Busy with another merge's, there may be none of ours to wait for.
        await Promise.race([
          ...going,
          new Promise((resolve) => setTimeout(resolve, 20)),
        ]);
        port = free();
      }
      if (failed) throw failed;
      const asked = askOf<Value>(port, {
        ...(told.has(port) ? {} : first),
        ...work,
      } as MergeWork).then(use);
      told.add(port);
      const settled: Promise<void> = asked
        .catch((error) => {
          failed ??= error;
        })
        .finally(() => going.delete(settled));
      going.add(settled);
    },
    /** Until one more of them is answered. */
    async settled() {
      await Promise.race(going);
      if (failed) throw failed;
    },
    async end() {
      await Promise.all(going);
      for (const port of told) void askOf(port, { type: 'done', job });
      if (failed) throw failed;
    },
  };
}

/** A shot whole, as the strips take their rows of it. */
export type WholeShot = Omit<FusionShot, 'data' | 'covered'> & {
  data: Uint8ClampedArray;
  covered?: Uint8Array;
};

type Broad = ReturnType<FusionStrip['add']>;

/** Its rows were handed out: it is whole no more. */
const letGoOf = ({ data, covered }: WholeShot) =>
  letGoOfBytes(data, ...(covered ? [covered] : []));

/**
 * A fusion in strips, one a worker: `weigh` every shot, then `add` every
 * one, then `made` gives each strip's rows as bytes. `end` lets go of it,
 * whether it was made or not.
 */
export async function fusionAway(fusion: Fusion) {
  const ports = await workers.get();
  const job = ++jobs;
  const strips = stripsOf(fusion, ports.length);
  const coarse = new CoarseFusion(fusion);
  const each = <Value>(work: (k: number) => MergeWork) =>
    Promise.all(strips.map((_, k) => askOf<Value>(ports[k], work(k))));
  /** Its rows of a shot, a strip each. */
  const partOf = (shot: WholeShot, k: number): FusionShot => {
    const [from, to] = strips[k].read;
    const { width } = fusion;
    const { channels, white, share } = shot;
    return {
      channels,
      white,
      data: shot.data.slice(from * width * channels, to * width * channels),
      ...(shot.covered
        ? { covered: shot.covered.slice(from * width, to * width) }
        : {}),
      ...(share ? { share: { ...share, data: share.data.slice() } } : {}),
    };
  };
  await each((k) => ({ type: 'strip', job, fusion, plan: strips[k] }));
  return {
    /** The shot is given: its pixels are let go of. */
    weigh: async (shot: WholeShot) => {
      const weighed = each((k) => ({
        type: 'weigh',
        job,
        shot: partOf(shot, k),
      }));
      letGoOf(shot);
      await weighed;
    },
    /** The same. */
    add: async (shot: WholeShot) => {
      const added = each<Broad>((k) => ({
        type: 'add',
        job,
        shot: partOf(shot, k),
      }));
      letGoOf(shot);
      coarse.add(await added);
    },
    async made(): Promise<
      { from: number; to: number; data: Uint8ClampedArray }[]
    > {
      const broad = coarse.made();
      const rows = await each<Uint8ClampedArray>(() => ({
        type: 'made',
        job,
        broad: broad.slice(),
      }));
      return rows.map((data, k) => {
        const [from, to] = strips[k].rows;
        return { from, to, data };
      });
    },
    end() {
      for (const [k] of strips.entries()) {
        void askOf(ports[k], { type: 'done', job }).catch(() => {});
      }
    },
  };
}
