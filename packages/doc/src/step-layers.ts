import { type LayerData, layersMade, type ToolRequest } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

/**
 * The layers a step draws, made once per step; null for an unknown tool.
 * Edits never change a step in place (each makes new values), so the layers
 * of a step an edit kept are the ones made before: after an edit of one
 * layer of a document of tens of thousands, its jobs, the photos it reads
 * and its assets make the layers of that one step again, not of all of
 * them. They are frozen, each and its props: whoever wants other props
 * makes a new layer.
 */
export function stepLayers(step: ToolRequest): readonly LayerData[] | null {
  const tool = getTool(step.toolId);
  return tool ? layersMade(tool, step) : null;
}
