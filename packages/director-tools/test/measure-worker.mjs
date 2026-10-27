// A worker of the measures' pool in tests (`measure-pool.mjs`): does a
// batch's job by its task's name (`runJob`: the parts it wrote handed
// back when not on shared memory), and says when it started and began
// handing back, then how much of its thread's time the job and its
// handing back took (serializing what it made is part of it).

import { parentPort } from 'node:worker_threads';

import { runJob } from '../src/check/runner.ts';
import { TASKS } from '../src/check/tasks.ts';

const now = () => performance.timeOrigin + performance.now();

parentPort.on('message', ({ id, task, job }) => {
  const start = now();
  const before = process.threadCpuUsage();
  const done = runJob(TASKS[task], job);
  parentPort.postMessage(
    { id, done, start, handing: now() },
    done.parts.filter(Boolean).map((part) => part.buffer),
  );
  const { user, system } = process.threadCpuUsage(before);
  parentPort.postMessage({ id, cpu: (user + system) / 1000 });
});
