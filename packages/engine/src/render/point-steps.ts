import type { Size } from '../core/types';
import { fusedLayerOf } from '../layers/gpu-points';
import type { FusedLayer } from './gpu/math/fused';
import type { StepJob } from './protocol';

/*
 * Worker only. Steps that only change each pixel's color, on their own
 * (an adjustment layer, not on a board, no mask, Normal): those in a row
 * run as one pass (`gpu/math/fused.ts`), on the preview (`previews.ts`) and at
 * full size (`pipeline.ts`), as a step lays them, opacity and all.
 */

/**
 * A step's layers as point passes (`fusedLayerOf`), its changes in turn;
 * null when any layer isn't one. A step that is off changes nothing.
 */
export function pointsOf(step: StepJob, size: Size): FusedLayer[] | null {
  if (step.board) return null;
  if (!step.enabled) return [];
  const layers: FusedLayer[] = [];
  try {
    for (const layer of step.layers) {
      const fused = fusedLayerOf(layer.kind, layer.props, size);
      if (!fused) return null;
      if (fused !== 'same') layers.push(fused);
    }
  } catch {
    // Its own run says why.
    return null;
  }
  return layers;
}
