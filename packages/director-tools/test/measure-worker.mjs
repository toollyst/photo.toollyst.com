// A worker of the measures' pool in tests (`measure-pool.mjs`): runs a
// batch's job by its task's name, and says how much of its thread's time
// it took.

import { parentPort } from 'node:worker_threads';

import { TASKS } from '../src/check/tasks.ts';

parentPort.on('message', ({ id, task, job }) => {
  const before = process.threadCpuUsage();
  const result = TASKS[task](job);
  const { user, system } = process.threadCpuUsage(before);
  parentPort.postMessage({ id, result, cpu: (user + system) / 1000 });
});
