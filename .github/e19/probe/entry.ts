import {
  RANK_PICTURES,
  rankRows,
} from '../../../packages/engine/src/render/bench-rank';
import { watchSubmits } from '../../../packages/engine/src/render/bench-submits';
import { gpuDevice } from '../../../packages/engine/src/render/gpu/device';
import {
  closePicture,
  newPicture,
} from '../../../packages/engine/src/render/gpu/picture';
import { rankPicture } from '../../../packages/engine/src/render/gpu/rank';
import * as old from './old';

Object.assign(globalThis, {
  api: {
    rankRows,
    RANK_PICTURES,
    watchSubmits,
    gpuDevice,
    closePicture,
    newPicture,
    rankPicture,
    old,
  },
});
