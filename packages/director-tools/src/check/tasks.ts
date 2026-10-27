// Every pass the measures cut into pieces, by the name a batch gives it
// (`runner.ts`): what a worker loads to run a measure's jobs. Nothing in
// the measures imports this; a worker does.

import { blockKindRows, blockMeanRows, neighbourRows } from './detail';
import { edgeRows, peakRows, voteRows } from './lines';
import {
  acrossRows,
  apartRows,
  downColumns,
  flatLevelRows,
  flatRows,
  growColumns,
  growRows,
  halvedRows,
  lessMeanRows,
  pixelRows,
  unweighRows,
  weighRows,
} from './scales';
import { sortList, stepRows, stripSteps, windowLeads } from './tells';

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
  steps: stepRows,
  stripSteps,
  sort: sortList,
  windows: windowLeads,
  kinds: blockKindRows,
  means: blockMeanRows,
  neighbours: neighbourRows,
  growRows,
  growColumns,
  edges: edgeRows,
  votes: voteRows,
  peaks: peakRows,
};
