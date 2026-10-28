// A pool of node workers that runs the measures' batches (a `Runner`),
// for the tests that hold the measures to their budget. The tasks are
// bundled once for the workers (esbuild, as the app's bundler would).

import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

import { build } from 'esbuild';

import { handedOver } from '../src/check/runner.ts';

/** A pool of `size` workers, its arrays on shared memory unless `shared` is false (each worker then hands back what it wrote). */
export async function startPool(size, { shared = true } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'measure-pool-'));
  const file = join(dir, 'worker.mjs');
  await build({
    entryPoints: [
      fileURLToPath(new URL('./measure-worker.mjs', import.meta.url)),
    ],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: file,
    logLevel: 'error',
  });
  const waiting = new Map();
  const spares = new Map();
  let next = 0;
  let closing = false;
  const now = () => performance.timeOrigin + performance.now();
  const workers = [];
  /**
   * The worker of `slot`. A job's two messages: what it made (with when
   * it started and began handing back), then its thread's time; or why
   * it failed. A worker that stops fails the jobs it had, and another
   * takes its place.
   */
  const startWorker = (slot) => {
    const worker = new Worker(file);
    workers[slot] = worker;
    worker.on('message', ({ id, done, start, handing, cpu, error, spare }) => {
      if (spare !== undefined) {
        spares.get(id)?.(spare);
        spares.delete(id);
        return;
      }
      const job = waiting.get(id);
      // A message after its job was failed (its worker stopped).
      if (!job) return;
      if (done) {
        job.done = done;
        job.hop = start - job.sent + (now() - handing);
        return;
      }
      waiting.delete(id);
      if (error) job.fail(new Error(error));
      else job.finish(job.done, cpu, job.hop);
    });
    worker.on('error', () => {});
    worker.on('exit', (code) => {
      if (closing) return;
      for (const [id, job] of waiting) {
        if (job.slot !== slot) continue;
        waiting.delete(id);
        job.fail(new Error(`a measure's worker stopped (${code})`));
      }
      startWorker(slot);
    });
  };
  for (let slot = 0; slot < size; slot++) startWorker(slot);
  // Each batch's busiest worker (the sum of its jobs' thread time, the
  // handing back in it) and the least hand-over of its jobs (there and
  // back, the time no thread works on it): the run's longest path.
  let longest = [];
  const runner = {
    bands: size,
    shared,
    map: (task, jobs) => {
      const busy = new Array(size).fill(0);
      let hop = Number.POSITIVE_INFINITY;
      return Promise.all(
        jobs.map(
          (job, i) =>
            new Promise((resolve, reject) => {
              const id = next++;
              const entry = {
                slot: i % size,
                finish: (done, cpu, took) => {
                  busy[i % size] += cpu;
                  hop = Math.min(hop, took);
                  resolve(done);
                },
                fail: reject,
              };
              waiting.set(id, entry);
              workers[i % size].postMessage({ id, task, job }, handedOver(job));
              entry.sent = now();
            }),
        ),
      ).then((done) => {
        longest.push(Math.max(...busy) + (jobs.length ? hop : 0));
        return done;
      });
    },
    // Only arrays sent in parts are kept spare: none on shared memory.
    rest: () => {
      if (shared) return;
      for (const worker of workers) worker.postMessage({ rest: true });
    },
  };
  return {
    runner,
    /**
     * `run`, timed: its wall time, and its longest path (this thread's
     * time and each batch's busiest worker and least hand-over: the wall
     * time with a free core for every worker, however busy the machine
     * is), with the load and whether there was a core to spare for
     * every worker and this thread then.
     */
    async time(run) {
      longest = [];
      const load = loadavg()[0];
      const spare = load + size + 1 <= availableParallelism();
      const before = process.threadCpuUsage();
      const start = performance.now();
      const result = await run();
      const wall = performance.now() - start;
      const { user, system } = process.threadCpuUsage(before);
      const path = (user + system) / 1000 + longest.reduce((a, b) => a + b, 0);
      return { result, wall, path, load, spare };
    },
    /** How many bytes each worker's spare arrays hold, after the jobs it was given. */
    spareBytes() {
      return Promise.all(
        workers.map(
          (worker) =>
            new Promise((resolve) => {
              const id = next++;
              spares.set(id, resolve);
              worker.postMessage({ id, spare: true });
            }),
        ),
      );
    },
    /** Stops the worker of `slot`, as a crash would. */
    async stopWorker(slot) {
      await workers[slot].terminate();
    },
    async close() {
      closing = true;
      await Promise.all(workers.map((worker) => worker.terminate()));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
