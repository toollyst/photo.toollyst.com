import * as bench from '../../../packages/engine/src/render/bench-rank';
import { gpuDevice } from '../../../packages/engine/src/render/gpu/device';
import * as pictures from '../../../packages/engine/src/render/gpu/picture';
import * as rank from '../../../packages/engine/src/render/gpu/rank';
import * as planes from '../../../packages/engine/src/render/gpu/rank-planes';
import * as old from './old';

Object.assign(globalThis, {
  api: { ...bench, ...pictures, ...rank, ...planes, gpuDevice, old },
});
