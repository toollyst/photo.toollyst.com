import { getTool, toolZone, type Zone } from '@photo/engine-tools';

import type { Step } from './document';

/** Where a step sits: canvas operations, a layer in the stack, or export settings. */
export function stepZone(step: Pick<Step, 'toolId'>): Zone {
  const tool = getTool(step.toolId);
  return tool ? toolZone(tool) : 'layer';
}
