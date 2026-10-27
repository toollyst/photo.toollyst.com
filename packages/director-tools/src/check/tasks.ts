// Every pass the measures cut into pieces, by the name a batch gives it
// (`runner.ts`): what a worker loads to run a measure's jobs. Nothing in
// the measures imports this; a worker does.

import {
  acrossRows,
  apartRows,
  downColumns,
  flatLevelRows,
  flatRows,
  halvedRows,
  lessMeanRows,
  pixelRows,
  unweighRows,
  weighRows,
} from './scales';

export const TASKS: Record<string, (job: never) => unknown> = {
  pixels: pixelRows,
  weigh: weighRows,
  unweigh: unweighRows,
  across: acrossRows,
  down: downColumns,
  halved: halvedRows,
  flatLevel: flatLevelRows,
  flat: flatRows,
  apart: apartRows,
  lessMean: lessMeanRows,
};
