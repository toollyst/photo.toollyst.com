import * as bench from '../../../packages/engine/src/render/bench-rank';
import { gpuDevice } from '../../../packages/engine/src/render/gpu/device';
import * as pictures from '../../../packages/engine/src/render/gpu/picture';
import * as rank from '../../../packages/engine/src/render/gpu/rank';
import * as old from './old';
import * as rows from './rows';

Object.assign(globalThis, {
  api: { ...bench, ...pictures, ...rank, gpuDevice, old, rows },
});
