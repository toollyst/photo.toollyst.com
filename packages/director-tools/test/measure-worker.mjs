// A worker of the measures' pool in tests (`measure-pool.mjs`): does a
// batch's job by its task's name (`runJob`: the parts it wrote handed
// back when not on shared memory), and says when it started and began
// handing back, then how much of its thread's time the job and its
// handing back took (serializing what it made is part of it); or why the
// job failed. When a plan is done it lets its spare arrays go (`rest`),
// and says how many bytes they hold when asked (`spare`).

import { parentPort } from 'node:worker_threads';

import { letSpareGo, runJob, spareBytes } from '../src/check/runner.ts';
import { TASKS } from '../src/check/tasks.ts';

const now = () => performance.timeOrigin + performance.now();

parentPort.on('message', ({ id, task, job, rest, spare }) => {
  if (rest) {
    letSpareGo();
    return;
  }
  if (spare) {
    parentPort.postMessage({ id, spare: spareBytes() });
    return;
  }
  const start = now();
  const before = process.threadCpuUsage();
  let done;
  try {
    if (!TASKS[task]) throw new Error(`no task ${task}`);
    done = runJob(TASKS[task], job);
  } catch (error) {
    parentPort.postMessage({ id, error: String(error?.stack ?? error) });
    return;
  }
  parentPort.postMessage(
    { id, done, start, handing: now() },
    done.parts.filter(Boolean).map((part) => part.buffer),
  );
  const { user, system } = process.threadCpuUsage(before);
  parentPort.postMessage({ id, cpu: (user + system) / 1000 });
});
