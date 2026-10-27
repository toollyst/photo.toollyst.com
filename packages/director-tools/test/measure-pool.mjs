// A pool of node workers that runs the measures' batches (a `Runner`),
// for the tests that hold the measures to their budget. The tasks are
// bundled once for the workers (esbuild, as the app's bundler would).

import { mkdtempSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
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
  for (const worker of workers) {
    worker.on('message', ({ id, done, cpu }) => {
      waiting.get(id)?.(done, cpu);
      waiting.delete(id);
    });
  }
  // Each batch's longest job (its thread's time): the run's longest path.
  let slowest = [];
  const runner = {
    bands: size,
    shared,
    map: (task, jobs) => {
      const cpus = [];
      return Promise.all(
        jobs.map(
          (job, i) =>
            new Promise((resolve) => {
              const id = next++;
              waiting.set(id, (done, cpu) => {
                cpus.push(cpu);
                resolve(done);
              });
              workers[i % size].postMessage({ id, task, job });
            }),
        ),
      ).then((done) => {
        slowest.push(Math.max(0, ...cpus));
        return done;
      });
    },
  };
  return {
    runner,
    /**
     * `run`, timed: its wall time, and its longest path (this thread's
     * time and each batch's longest job: the wall time with a free core
     * for every job, however busy the machine is), with the load.
     */
    async time(run) {
      slowest = [];
      const load = loadavg()[0];
      const before = process.threadCpuUsage();
      const start = performance.now();
      const result = await run();
      const wall = performance.now() - start;
      const { user, system } = process.threadCpuUsage(before);
      const path = (user + system) / 1000 + slowest.reduce((a, b) => a + b, 0);
      return { result, wall, path, load };
    },
    async close() {
      await Promise.all(workers.map((worker) => worker.terminate()));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
