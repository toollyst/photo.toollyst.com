import type { GpuRenderer } from '../render/gpu/renderer';
import type { PropSchema } from '../schema';
import type { LayerKind } from '.';
import { gpuCurve } from './curve/gpu';
import { gpuExposure } from './exposure/gpu';
import { gpuLevels } from './levels/gpu';

/*
 * Worker only. The layers the GPU engine computes so far. When every kind
 * is here the engine switches to them and `renderers.ts` goes
 * (docs/high-bit-pipeline.md).
 */
export const gpuRenderers: Partial<Record<LayerKind, GpuRenderer<PropSchema>>> =
  {
    curve: gpuCurve as GpuRenderer<PropSchema>,
    exposure: gpuExposure as GpuRenderer<PropSchema>,
    levels: gpuLevels as GpuRenderer<PropSchema>,
  };
