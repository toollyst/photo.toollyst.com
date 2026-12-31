import type { FusedLayer, GpuPoint } from '../render/gpu/math/fused';
import { normalizeProps, type PropSchema } from '../schema';
import { getLayerSpec, type LayerKind, type layerSpecs } from '.';
import { adjustPoint } from './adjust/gpu';
import { channelMixerPoint } from './channel-mixer/gpu';
import { colorBalancePoint } from './color-balance/gpu';
import { colorGradingPoint } from './color-grading/gpu';
import { curvePoint } from './curve/gpu';
import { isMaskable, layerSchema } from './define';
import { exposurePoint } from './exposure/gpu';
import { huePoint } from './hue/gpu';
import { levelsPoint } from './levels/gpu';
import { selectiveColorPoint } from './selective-color/gpu';
import { vignettePoint } from './vignette/gpu';

/*
 * Worker only. The layers whose GPU work is one pass on each pixel's
 * color (`GpuPoint`, `render/gpu/math/fused.ts`): several in a row run as one.
 */

const byKind: {
  [K in LayerKind]?: GpuPoint<(typeof layerSpecs)[K]['props']>;
} = {
  adjust: adjustPoint,
  'channel-mixer': channelMixerPoint,
  'color-balance': colorBalancePoint,
  'color-grading': colorGradingPoint,
  curve: curvePoint,
  exposure: exposurePoint,
  hue: huePoint,
  levels: levelsPoint,
  'selective-color': selectiveColorPoint,
  vignette: vignettePoint,
};

const gpuPoints = byKind as Partial<Record<string, GpuPoint<PropSchema>>>;

/**
 * A layer as a step lays it, when that is one point pass at an opacity: a
 * pixel layer with a point, no mask, Normal. `'same'` when it changes
 * nothing; null when it can't be fused (another blend, a mask, an
 * overlay, or a point that needs the picture). Its settings' faults
 * throw, as its renderer's would.
 */
export function fusedLayerOf(
  kind: string,
  given: Record<string, unknown>,
  size: { width: number; height: number },
): FusedLayer | 'same' | null {
  const point = gpuPoints[kind];
  const spec = getLayerSpec(kind);
  if (!point || !spec || spec.role !== 'pixel' || spec.overlay) return null;
  const props = normalizeProps(layerSchema(spec), given);
  if (isMaskable(spec) && (spec.ownMask || props.mask !== 'none')) return null;
  if (props.blend !== 'source-over') return null;
  const op = point(props as never, size);
  if (op === 'same' || !op) return op;
  return { op, opacity: Number(props.opacity) };
}
