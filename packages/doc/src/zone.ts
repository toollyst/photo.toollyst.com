import { getTool, toolZone, type Zone } from '@photo/engine-tools';

import type { Step } from './document';

/**
 * Where a step sits: canvas operations, a layer in the stack, or export
 * settings. One on the photo's side (`photoSide`) is with the canvas
 * operations, whatever its layer does.
 */
export function stepZone(step: Pick<Step, 'toolId' | 'photoSide'>): Zone {
  if (step.photoSide) return 'canvas';
  const tool = getTool(step.toolId);
  return tool ? toolZone(tool) : 'layer';
}
