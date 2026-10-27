// Every pass the measures cut into pieces, by the name a batch gives it
// (`runner.ts`): what a worker loads to run a measure's jobs. Nothing in
// the measures imports this; a worker does.

import { kindsTask, meansTask, neighboursTask } from './detail';
import { edgesTask, peaksTask, votesTask } from './lines';
import type { Task } from './runner';
import {
  acrossTask,
  apartTask,
  downTask,
  flatLevelTask,
  flatTask,
  growColumnsTask,
  growRowsTask,
  halvedTask,
  lessMeanTask,
  pixelsTask,
  unweighTask,
  weighTask,
} from './scales';
import { sortTask, stepsTask, stripStepsTask, windowsTask } from './tells';

export const TASKS: Record<string, Task<never>> = Object.fromEntries(
  (
    [
      pixelsTask,
      weighTask,
      unweighTask,
      acrossTask,
      downTask,
      halvedTask,
      flatLevelTask,
      flatTask,
      apartTask,
      lessMeanTask,
      stepsTask,
      stripStepsTask,
      sortTask,
      windowsTask,
      kindsTask,
      meansTask,
      neighboursTask,
      growRowsTask,
      growColumnsTask,
      edgesTask,
      votesTask,
      peaksTask,
    ] as Task<never>[]
  ).map((each) => [each.name, each]),
);
