import type { GpuRenderer } from '../render/gpu/renderer';
import type { PropSchema } from '../schema';
import type { LayerKind } from '.';
import { gpuCurve } from './curve/gpu';
import { gpuDuotone } from './duotone/gpu';
import { gpuEqualize } from './equalize/gpu';
import { gpuExposure } from './exposure/gpu';
import { gpuGradientMap } from './gradient-map/gpu';
import { gpuLevels } from './levels/gpu';
import { gpuPosterize } from './posterize/gpu';
import { gpuThreshold } from './threshold/gpu';

/*
 * Worker only. The layers the GPU engine computes so far. When every kind
 * is here the engine switches to them and `renderers.ts` goes
 * (docs/high-bit-pipeline.md).
 */
export const gpuRenderers: Partial<Record<LayerKind, GpuRenderer<PropSchema>>> =
  {
    curve: gpuCurve as GpuRenderer<PropSchema>,
    duotone: gpuDuotone as GpuRenderer<PropSchema>,
    equalize: gpuEqualize as GpuRenderer<PropSchema>,
    exposure: gpuExposure as GpuRenderer<PropSchema>,
    'gradient-map': gpuGradientMap as GpuRenderer<PropSchema>,
    levels: gpuLevels as GpuRenderer<PropSchema>,
    posterize: gpuPosterize as GpuRenderer<PropSchema>,
    threshold: gpuThreshold as GpuRenderer<PropSchema>,
  };
