// A pool of node workers that runs the measures' batches (a `Runner`),
// for the tests that hold the measures to their budget. The tasks are
// bundled once for the workers (esbuild, as the app's bundler would).

import { mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

import { build } from 'esbuild';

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
  const workers = Array.from({ length: size }, () => new Worker(file));
  const waiting = new Map();
  let next = 0;
  const now = () => performance.timeOrigin + performance.now();
  // A job's two messages: what it made (with when it started and began
  // handing back), then its thread's time.
  for (const worker of workers) {
    worker.on('message', ({ id, done, start, handing, cpu }) => {
      const job = waiting.get(id);
      if (done) {
        job.done = done;
        job.hop = start - job.sent + (now() - handing);
        return;
      }
      waiting.delete(id);
      job.finish(job.done, cpu, job.hop);
    });
  }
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
            new Promise((resolve) => {
              const id = next++;
              const entry = {
                finish: (done, cpu, took) => {
                  busy[i % size] += cpu;
                  hop = Math.min(hop, took);
                  resolve(done);
                },
              };
              waiting.set(id, entry);
              workers[i % size].postMessage({ id, task, job });
              entry.sent = now();
            }),
        ),
      ).then((done) => {
        longest.push(Math.max(...busy) + (jobs.length ? hop : 0));
        return done;
      });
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
    async close() {
      await Promise.all(workers.map((worker) => worker.terminate()));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
