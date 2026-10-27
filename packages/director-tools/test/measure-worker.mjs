// A worker of the measures' pool in tests (`measure-pool.mjs`): does a
// batch's job by its task's name (`runJob`: the parts it wrote handed
// back when not on shared memory), and says how much of its thread's
// time it took.

import { parentPort } from 'node:worker_threads';

import { runJob } from '../src/check/runner.ts';
import { TASKS } from '../src/check/tasks.ts';

parentPort.on('message', ({ id, task, job }) => {
  const before = process.threadCpuUsage();
  const done = runJob(TASKS[task], job);
  const { user, system } = process.threadCpuUsage(before);
  parentPort.postMessage(
    { id, done, cpu: (user + system) / 1000 },
    done.parts.filter(Boolean).map((part) => part.buffer),
  );
});
